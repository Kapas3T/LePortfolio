import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, open, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { Track } from "@/lib/db/schema";
import { env } from "@/lib/server/env";
import { TrackError } from "@/lib/server/http";

// Layout: <MEDIA_DIR>/tracks/<id>/cover.<ext> and <MEDIA_DIR>/tracks/<id>/v<n>/{original.<ext>, hq.flac, hls/}
let root: string | undefined;
const mediaRoot = () => (root ??= path.resolve(env.mediaDir));

export const trackDir = (id: string) => path.join(mediaRoot(), "tracks", id);
export const versionDir = (id: string, version: number) => path.join(trackDir(id), `v${version}`);
export const originalFile = (id: string, version: number, ext: string) => path.join(versionDir(id, version), `original.${ext}`);
export const flacFile = (id: string, version: number) => path.join(versionDir(id, version), "hq.flac");
export const hlsDir = (id: string, version: number) => path.join(versionDir(id, version), "hls");
export const coverFile = (id: string, ext: string) => path.join(trackDir(id), `cover.${ext}`);

/** The max-quality file of the live version: the FLAC made from a WAV/AIFF, or the original. Null before the first version is live. */
export function hqFile(track: Track): string | null {
  if (track.liveVersion == null || !track.hqExt) return null;
  const flac = flacFile(track.id, track.liveVersion);
  // `originalExt` describes the latest upload, which may not be the live version: look at the disk instead.
  if (track.hqExt === "flac" && existsSync(flac)) return flac;
  return originalFile(track.id, track.liveVersion, track.hqExt);
}

/** The upload of the live version, found on disk: the `original*` columns describe the latest upload, which may not be live yet. */
export async function liveOriginalFile(track: Track): Promise<{ file: string; ext: string } | null> {
  if (track.liveVersion == null) return null;
  const dir = versionDir(track.id, track.liveVersion);
  for (const name of (await ifExists(readdir(dir))) ?? []) {
    const ext = /^original\.([a-z0-9]+)$/.exec(name)?.[1];
    if (ext) return { file: path.join(dir, name), ext };
  }
  return null;
}

/** What `pending` resolves to, or null when it failed because the file or folder doesn't exist. */
export async function ifExists<T>(pending: Promise<T>): Promise<T | null> {
  try {
    return await pending;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/**
 * `file`, or the inclusive byte range of it, as a web stream for a response body. The file is opened at the first read:
 * a body nobody reads (Next answers HEAD with GET and drops the body) must not hold a descriptor open.
 */
export function readStream(file: string, range?: { start: number; end: number }): ReadableStream<Uint8Array> {
  let chunks: AsyncIterator<Buffer> | undefined;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      chunks ??= createReadStream(file, range)[Symbol.asyncIterator]();
      const { done, value } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    },
    async cancel() {
      await chunks?.return?.(); // destroys the file stream, which closes the descriptor
    },
  }, { highWaterMark: 0 });
}

function formatBytes(bytes: number): string {
  if (bytes >= 2 ** 30 && bytes % 2 ** 30 === 0) return `${bytes / 2 ** 30} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}

/** Streams `body` to `file` without buffering it. Over `maxBytes`, or on any error, the partial file is removed. */
export async function writeStream(body: ReadableStream<Uint8Array>, file: string, maxBytes: number): Promise<number> {
  await mkdir(path.dirname(file), { recursive: true });
  const reader = body.getReader();
  let size = 0;
  async function* chunks() {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      size += value.byteLength;
      if (size > maxBytes) throw new TrackError("too_large", `This file is over the ${formatBytes(maxBytes)} limit.`);
      yield value;
    }
  }
  try {
    await pipeline(chunks(), createWriteStream(file));
    return size;
  } catch (e) {
    await reader.cancel().catch(() => {});
    await rm(file, { force: true });
    throw e;
  }
}

const AUDIO_EXTENSIONS = ["wav", "aif", "aiff", "flac", "mp3", "m4a", "aac", "ogg", "opus"];

const AUDIO_MIMES: Record<string, string> = {
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/vnd.wave": "wav",
  "audio/aiff": "aiff", "audio/x-aiff": "aiff",
  "audio/flac": "flac", "audio/x-flac": "flac",
  "audio/mpeg": "mp3", "audio/mp3": "mp3",
  "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a",
  "audio/aac": "aac", "audio/x-aac": "aac",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
};

const extOf = (name: string) => /\.([^./\\]+)$/.exec(name)?.[1].toLowerCase() ?? "";
const mimeOf = (mime?: string | null) => mime?.split(";")[0].trim().toLowerCase() ?? "";

export function audioExtension(name: string, mime?: string | null): string | null {
  const ext = extOf(name);
  if (AUDIO_EXTENSIONS.includes(ext)) return ext;
  return AUDIO_MIMES[mimeOf(mime)] ?? null;
}

export function imageExtension(name: string, mime?: string | null): "jpg" | "png" | "webp" | null {
  const ext = extOf(name);
  if (ext === "jpg" || ext === "jpeg") return "jpg";
  if (ext === "png" || ext === "webp") return ext;
  const type = mimeOf(mime);
  if (type === "image/jpeg") return "jpg";
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return null;
}

/** The image type read from the file's first bytes, whatever its name says. */
export async function sniffImage(file: string): Promise<"jpg" | "png" | "webp" | null> {
  const handle = await open(file, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(12), 0, 12, 0);
    const head = buffer.subarray(0, bytesRead);
    if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
    if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
    if (head.length === 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "webp";
    return null;
  } finally {
    await handle.close();
  }
}

const MIME_BY_EXT: Record<string, string> = {
  wav: "audio/wav", aif: "audio/aiff", aiff: "audio/aiff", flac: "audio/flac", mp3: "audio/mpeg",
  m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", opus: "audio/ogg",
};

export function audioMime(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? "application/octet-stream";
}
