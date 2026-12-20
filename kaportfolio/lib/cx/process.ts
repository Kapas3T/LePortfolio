import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { TrackError } from "@/lib/server/http";
import { computePeaks, encodeFlac, encodeHls, probeAudio } from "./ffmpeg";
import { flacFile, hlsDir, originalFile, trackDir, versionDir } from "./storage";
import { getTrack, markFailed, markInterrupted, markProcessed, markProcessing } from "./tracks";

/** Lossless sources that become FLAC for max quality; every other format is served as uploaded. */
const TO_FLAC = new Set(["wav", "aif", "aiff"]);

/** Processes the track's latest version; on success it goes live and the older versions' files are removed. */
export async function processTrack(id: string): Promise<void> {
  const track = await getTrack(id);
  if (!track || (track.processing !== "pending" && track.processing !== "processing")) return;
  const { version, originalExt: ext } = track;
  const source = originalFile(id, version, ext);
  await markProcessing(id, version);

  let result: { durationMs: number; peaks: number[]; hqExt: string };
  try {
    const { durationMs } = await probeAudio(source);
    const peaks = await computePeaks(source, durationMs);
    await rm(hlsDir(id, version), { recursive: true, force: true }); // a restart mid-encode leaves a partial ladder
    await encodeHls(source, hlsDir(id, version));
    if (TO_FLAC.has(ext)) await encodeFlac(source, flacFile(id, version));
    result = { durationMs, peaks, hqExt: TO_FLAC.has(ext) ? "flac" : ext };
  } catch (e) {
    if (e instanceof TrackError && e.code === "not_audio") {
      // The file itself is unusable: this version goes.
      await rm(versionDir(id, version), { recursive: true, force: true });
      await markFailed(id, version, e.message);
      return;
    }
    // Not the file's fault (ffmpeg missing or killed, disk full…): an upload is never lost. Only what was derived
    // from it goes, and the version waits for the next start to be processed again.
    console.error(`cx: processing ${id} v${version} interrupted`, e);
    await rm(hlsDir(id, version), { recursive: true, force: true });
    await rm(flacFile(id, version), { force: true });
    await markInterrupted(id, version, "Processing was interrupted; it will resume when the server restarts.");
    return;
  }

  if (!(await markProcessed(id, version, result))) {
    await rm(trackDir(id), { recursive: true, force: true }); // deleted while processing
    return;
  }
  // Older versions go; a newer upload that arrived meanwhile stays for its own job.
  for (const entry of await readdir(trackDir(id)).catch(() => [])) {
    const n = /^v(\d+)$/.exec(entry)?.[1];
    if (n && Number(n) < version) await rm(path.join(trackDir(id), entry), { recursive: true, force: true });
  }
}
