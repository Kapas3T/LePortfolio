import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { TrackError } from "@/lib/server/http";

const PEAKS_SAMPLE_RATE = 8000;

/** The process ran and exited non-zero: unlike a spawn error or a kill, this says something about its input. */
class ExitError extends Error {}

/**
 * Spawns `cmd` without a shell. Stdout goes to `onStdout` (drained without it).
 * Rejects with an `ExitError` (holding the end of stderr) on a non-zero exit, with a plain Error when killed by a signal,
 * and with the spawn error (ENOENT, EMFILE…) when it can't start.
 */
function spawnChecked(cmd: string, args: string[], onStdout?: (chunk: Buffer) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
    if (onStdout) child.stdout.on("data", onStdout);
    else child.stdout.resume();
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) resolve();
      else if (code !== null) reject(new ExitError(`${cmd} exited with ${code}: ${stderr.trim()}`));
      else reject(new Error(`${cmd} was killed by ${signal}: ${stderr.trim()}`));
    });
  });
}

export function run(cmd: string, args: string[]): Promise<void> {
  return spawnChecked(cmd, args);
}

export async function probeAudio(file: string): Promise<{ durationMs: number }> {
  const notAudio = new TrackError("not_audio", "This file isn't a readable audio file.");
  let out = "";
  try {
    await spawnChecked("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", file], (chunk) => { out += chunk; });
  } catch (e) {
    // Only ffprobe refusing the file says the file isn't audio; ffprobe missing or killed is not the file's fault.
    throw e instanceof ExitError ? notAudio : e;
  }
  const info = JSON.parse(out) as { streams?: { codec_type?: string }[]; format?: { duration?: string } };
  const seconds = Number(info.format?.duration);
  if (!info.streams?.some((s) => s.codec_type === "audio") || !Number.isFinite(seconds) || seconds <= 0) throw notAudio;
  return { durationMs: Math.round(seconds * 1000) };
}

/** The loudest absolute sample of each of `buckets` slices, normalised so the loudest slice is 1. */
export async function computePeaks(file: string, durationMs: number, buckets = 1000): Promise<number[]> {
  const bucketSize = Math.max(1, Math.ceil((durationMs * (PEAKS_SAMPLE_RATE / 1000)) / buckets));
  const peaks = new Array<number>(buckets).fill(0);
  let sample = 0;
  let rest: Buffer | null = null;
  await spawnChecked("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(PEAKS_SAMPLE_RATE), "-f", "f32le", "-"], (chunk) => {
    const buf: Buffer = rest ? Buffer.concat([rest, chunk]) : chunk;
    const whole = buf.length - (buf.length % 4);
    for (let offset = 0; offset < whole; offset += 4, sample++) {
      const bucket = Math.floor(sample / bucketSize);
      if (bucket >= buckets) continue;
      const value = Math.abs(buf.readFloatLE(offset));
      if (value > peaks[bucket]) peaks[bucket] = value;
    }
    rest = whole < buf.length ? buf.subarray(whole) : null;
  });
  const max = Math.max(...peaks);
  return max > 0 ? peaks.map((p) => Math.round((p / max) * 1000) / 1000) : peaks;
}

/** AAC 128 kb/s in 6 s segments, AES-128 with a fresh key: `key.bin`, `index.m3u8` (key URI `key`), `seg_000.ts`… */
export async function encodeHls(file: string, outDir: string): Promise<void> {
  await mkdir(outDir, { recursive: true });
  const keyFile = path.resolve(outDir, "key.bin");
  const keyInfo = path.join(outDir, "key.info");
  await writeFile(keyFile, randomBytes(16));
  await writeFile(keyInfo, `key\n${keyFile}\n`);
  try {
    await run("ffmpeg", [
      "-v", "error", "-y", "-i", file, "-vn", "-map", "0:a:0",
      "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "44100",
      "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
      "-hls_key_info_file", keyInfo,
      "-hls_segment_filename", path.join(outDir, "seg_%03d.ts"),
      path.join(outDir, "index.m3u8"),
    ]);
  } finally {
    await rm(keyInfo, { force: true });
  }
}

export async function encodeFlac(file: string, out: string): Promise<void> {
  await run("ffmpeg", ["-v", "error", "-y", "-i", file, "-vn", "-c:a", "flac", out]);
}
