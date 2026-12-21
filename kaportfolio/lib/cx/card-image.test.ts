import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { coverFile } from "./storage";
import { readCover, renderTrackCard } from "./card-image";

const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

test("the card is a 1200×630 PNG", async () => {
  const res = await renderTrackCard({ title: "Late night prod", peaks: Array(1000).fill(0.5), kind: "unreleased", bpm: 140, key: "Fm" });
  const png = Buffer.from(await res.arrayBuffer());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
});

test("a very long title, no peaks and no BPM still render", async () => {
  const res = await renderTrackCard({ title: "x".repeat(300), peaks: [], kind: "released", bpm: null, key: null });
  expect(pngSize(Buffer.from(await res.arrayBuffer()))).toEqual([1200, 630]);
});

const base = { title: "T", peaks: [0.5], kind: "released" as const, bpm: null, key: null };

test("cards are cached for five minutes, or as told", async () => {
  expect((await renderTrackCard(base)).headers.get("cache-control")).toBe("public, max-age=300, s-maxage=300");
  expect((await renderTrackCard(base, "no-store")).headers.get("cache-control")).toBe("no-store");
});

test("a corrupt cover is dropped, the card still renders", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const cover = new Uint8Array([0x89, 1, 2, 3, 4, 5, 6, 7]).buffer;
  const res = await renderTrackCard({ ...base, cover });
  expect(pngSize(Buffer.from(await res.arrayBuffer()))).toEqual([1200, 630]);
  expect(warn).toHaveBeenCalled();
});

test("an unreadable cover file gives no cover instead of an error", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  // A directory where the file should be: readFile fails with EISDIR, not ENOENT.
  const dir = path.dirname(coverFile("x", "png"));
  await mkdir(coverFile("x", "png"), { recursive: true });
  expect(await readCover({ id: "x", coverExt: "png" })).toBeNull();
  await rm(dir, { recursive: true, force: true });
});
