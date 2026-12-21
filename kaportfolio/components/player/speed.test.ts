import { expect, test } from "vitest";
import { formatDuration } from "@/lib/cx/text";
import { SPEEDS, applyRate, listeningSeconds, loadSpeed } from "./speed";

test("speed presets match the spec", () => {
  expect(SPEEDS.map((s) => [s.id, s.rate])).toEqual([["super-slowed", 0.7], ["slowed", 0.85], ["normal", 1], ["sped-up", 1.25]]);
});
test("durations are shown in listening time", () => {
  expect(formatDuration(listeningSeconds(222, 0.85))).toBe("4:21");
  expect(formatDuration(listeningSeconds(222, 1.25))).toBe("2:57");
});
test("the saved speed is restored, and junk falls back to normal", () => {
  expect(loadSpeed({ getItem: () => "slowed" })).toBe("slowed");
  expect(loadSpeed({ getItem: () => "fast" })).toBe("normal");
  expect(loadSpeed({ getItem: () => null })).toBe("normal");
});
test("applying a rate turns pitch preservation off, prefixed versions included", () => {
  const a = { playbackRate: 1, defaultPlaybackRate: 1, preservesPitch: true, mozPreservesPitch: true, webkitPreservesPitch: true } as unknown as HTMLMediaElement;
  applyRate(a, 0.7);
  expect(a).toMatchObject({ playbackRate: 0.7, defaultPlaybackRate: 0.7, preservesPitch: false, mozPreservesPitch: false, webkitPreservesPitch: false });
});
