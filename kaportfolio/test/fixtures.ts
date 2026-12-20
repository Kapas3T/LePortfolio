import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { run } from "@/lib/cx/ffmpeg";
import type { Track } from "@/lib/db/schema";
import { env } from "@/lib/server/env";

/** A scratch path under MEDIA_DIR/tmp (its folder is created), emptied by `resetMedia`. */
export function tmp(name: string): string {
  const file = path.join(env.mediaDir, "tmp", name);
  mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

/** A 440 Hz stereo tone, 44.1 kHz. */
export async function makeTone(file: string, seconds: number, format: "wav" | "mp3"): Promise<string> {
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, "-ac", "2", "-ar", "44100", "-f", format, file]);
  return file;
}

/** A path to an existing file streams that file; any other string (or bytes) is the body itself. */
export function streamOf(source: string | Uint8Array): ReadableStream<Uint8Array> {
  if (typeof source === "string" && existsSync(source)) {
    return Readable.toWeb(createReadStream(source)) as unknown as ReadableStream<Uint8Array>;
  }
  const bytes = typeof source === "string" ? new TextEncoder().encode(source) : source;
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/**
 * `dir` resolved, if it is a `.test-media` folder; throws otherwise. `.env.test` doesn't override a MEDIA_DIR already
 * set in the shell, so without this a test run could wipe real media.
 */
export function testMediaDir(dir: string): string {
  const resolved = path.resolve(dir);
  if (path.basename(resolved) !== ".test-media") {
    throw new Error(`Refusing to delete ${resolved}: tests only delete a folder named .test-media (check MEDIA_DIR).`);
  }
  return resolved;
}

export async function resetMedia(): Promise<void> {
  const dir = testMediaDir(env.mediaDir);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
}

/** A 2 s track, uploaded and processed (still a draft). The track service is loaded lazily so tests of ffmpeg alone don't need it. */
export async function processedTrack(title: string): Promise<Track> {
  const { createTrack, getTrack } = await import("@/lib/cx/tracks");
  const { whenIdle } = await import("@/lib/cx/queue");
  const tone = await makeTone(tmp(`${randomUUID()}.wav`), 2, "wav");
  const created = await createTrack({ body: streamOf(tone), filename: "tone.wav", title, maxBytes: 2 ** 30 });
  await whenIdle();
  const track = await getTrack(created.id);
  if (track?.processing !== "ready") throw new Error(`processedTrack: processing ended as ${track?.processing}: ${track?.processingError}`);
  return track;
}
