import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { TrackError } from "@/lib/server/http";
import { computePeaks, encodeFlac, encodeHls, probeAudio } from "./ffmpeg";
import { flacFile, hlsDir, originalFile, trackDir, versionDir } from "./storage";
import { getTrack, markFailed, markProcessed, markProcessing } from "./tracks";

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
    await rm(versionDir(id, version), { recursive: true, force: true });
    if (!(e instanceof TrackError)) console.error(`cx: processing ${id} v${version} failed`, e);
    await markFailed(id, version, e instanceof TrackError ? e.message : "Processing failed: this file couldn't be converted.");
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
