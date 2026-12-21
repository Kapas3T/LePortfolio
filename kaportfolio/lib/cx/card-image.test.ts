import { expect, test } from "vitest";
import { renderTrackCard } from "./card-image";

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
