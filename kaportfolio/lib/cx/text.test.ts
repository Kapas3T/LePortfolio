import { expect, test } from "vitest";
import {
  formatDuration,
  normalizeKey,
  normalizeReleaseUrl,
  parseBpm,
  slugify,
  titleFromFilename,
} from "./text";

test.each([
  ["Late night prod", "late-night-prod"],
  ["Été 2026 ✨", "ete-2026"],
  ["  --Bounce!! v3--  ", "bounce-v3"],
  ["東京", "untitled"],
  ["", "untitled"],
])("slugify(%j)", (t, s) => expect(slugify(t)).toBe(s));
test("slugify caps at 60 characters without a trailing dash", () => {
  const s = slugify("a ".repeat(80));
  expect(s.length).toBeLessThanOrEqual(60);
  expect(s.endsWith("-")).toBe(false);
});

test.each([
  ["Fm", "Fm"], ["f#m", "F#m"], ["F minor", "Fm"], ["F# min", "F#m"], ["Bb", "Bb"],
  ["Ebmaj", "Eb"], ["A major", "A"], ["C♯m", "C#m"], ["D♭", "Db"], ["H", null], ["Fmm", null],
])("normalizeKey(%j)", (i, o) => expect(normalizeKey(i)).toBe(o));

test.each([["140", 140], ["140bpm", null], [92, 92], ["39", null], ["301", null], ["12.5", null], [null, null]])(
  "parseBpm(%j)", (i, o) => expect(parseBpm(i as never)).toBe(o));

test("release links keep only the platforms' own https hosts", () => {
  expect(normalizeReleaseUrl("spotify", "https://open.spotify.com/track/abc?si=1")).toBe("https://open.spotify.com/track/abc?si=1");
  expect(normalizeReleaseUrl("soundcloud", "https://on.soundcloud.com/xyz")).toBe("https://on.soundcloud.com/xyz");
  expect(normalizeReleaseUrl("spotify", "http://open.spotify.com/track/abc")).toBeNull();
  expect(normalizeReleaseUrl("spotify", "https://evil.example/open.spotify.com")).toBeNull();
  expect(normalizeReleaseUrl("soundcloud", "javascript:alert(1)")).toBeNull();
});

test.each([["late_night_v3.wav", "Late night v3"], ["BOUNCE-final  mix.mp3", "BOUNCE final mix"], [".wav", "Untitled"]])(
  "titleFromFilename(%j)", (i, o) => expect(titleFromFilename(i)).toBe(o));

test.each([[0, "0:00"], [222, "3:42"], [261.2, "4:21"], [3725, "62:05"]])("formatDuration(%j)", (i, o) => expect(formatDuration(i)).toBe(o));
// An audio element's duration is NaN until its metadata loads.
test.each([[NaN], [Infinity], [-Infinity]])("formatDuration(%s) shows 0:00", (i) => expect(formatDuration(i)).toBe("0:00"));
