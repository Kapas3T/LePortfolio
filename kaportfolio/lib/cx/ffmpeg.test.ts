import { readFile, writeFile } from "node:fs/promises";
import { beforeEach, expect, test } from "vitest";
import { makeTone, resetMedia, tmp } from "@/test/fixtures";
import { computePeaks, encodeHls, probeAudio, run } from "./ffmpeg";

beforeEach(resetMedia);

test("an 8 s tone gives its duration, 1000 peaks and a decryptable HLS ladder", async () => {
  const wav = await makeTone(tmp("t.wav"), 8, "wav");
  const { durationMs } = await probeAudio(wav);
  expect(durationMs).toBeGreaterThan(7900); expect(durationMs).toBeLessThan(8100);
  const peaks = await computePeaks(wav, durationMs);
  expect(peaks).toHaveLength(1000);
  expect(Math.max(...peaks)).toBe(1);
  await encodeHls(wav, tmp("hls"));
  const playlist = await readFile(tmp("hls/index.m3u8"), "utf8");
  expect(playlist).toContain('#EXT-X-KEY:METHOD=AES-128,URI="key"');
  expect(playlist.match(/seg_\d{3}\.ts/g)).toHaveLength(2); // 8 s in 6 s segments
  expect((await readFile(tmp("hls/key.bin"))).length).toBe(16);
  // ffmpeg reads the ladder back with the key: the encryption is standard AES-128
  await writeFile(tmp("hls/index-local.m3u8"), playlist.replace('URI="key"', `URI="${tmp("hls/key.bin")}"`));
  await expect(run("ffmpeg", ["-v", "error", "-allowed_extensions", "ALL", "-i", tmp("hls/index-local.m3u8"), "-f", "null", "-"])).resolves.toBeUndefined();
});

test("a text file is refused as not audio", async () => {
  await writeFile(tmp("x.wav"), "hello");
  await expect(probeAudio(tmp("x.wav"))).rejects.toMatchObject({ code: "not_audio" });
});

test("a probe that can't run is an error of its own, not a file that isn't audio", async () => {
  const wav = await makeTone(tmp("t.wav"), 1, "wav");
  const PATH = process.env.PATH;
  process.env.PATH = "/nonexistent";
  try {
    await expect(probeAudio(wav)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    process.env.PATH = PATH;
  }
});
