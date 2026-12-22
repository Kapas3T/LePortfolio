import { expect, test } from "vitest";
import { fitTitle, normalizeKey, parseCaption, titleFromFilename } from "./parse";

test.each([
  ["Late night prod 140 Fm", { title: "Late night prod", bpm: 140, key: "Fm" }],
  ["Late night prod Fm 140", { title: "Late night prod", bpm: 140, key: "Fm" }],
  ["Late night prod 140bpm", { title: "Late night prod", bpm: 140, key: null }],
  ["Late night prod | F minor", { title: "Late night prod", bpm: null, key: "Fm" }],
  ["Late night prod - 92 - C#m", { title: "Late night prod", bpm: 92, key: "C#m" }],
  ["I Am", { title: "I Am", bpm: null, key: null }], // a key needs a BPM or a separator next to it
  ["Plan A", { title: "Plan A", bpm: null, key: null }],
  ["Song 128 A", { title: "Song", bpm: 128, key: "A" }],
  ["Track 2024", { title: "Track 2024", bpm: null, key: null }],
  ["", { title: null, bpm: null, key: null }],
  ["Line one 140\nsecond line", { title: "Line one", bpm: 140, key: null }],
  ["\n\nFirst real line 90 Bb", { title: "First real line", bpm: 90, key: "Bb" }],
  ["Fast 301", { title: "Fast 301", bpm: null, key: null }],
  ["140 Fm", { title: null, bpm: 140, key: "Fm" }],
  ["Late night prod · 140 · Fm", { title: "Late night prod", bpm: 140, key: "Fm" }],
  ["Late night prod, 140, Fm", { title: "Late night prod", bpm: 140, key: "Fm" }],
  ["Song 140 128", { title: "Song 140", bpm: 128, key: null }],
  ["A, B and C", { title: "A, B and C", bpm: null, key: null }],
  ["Hello, world 140 Fm", { title: "Hello, world", bpm: 140, key: "Fm" }],
  ["Rock·Roll 120", { title: "Rock·Roll", bpm: 120, key: null }],
  ["Dance|Mix", { title: "Dance|Mix", bpm: null, key: null }],
  ["prod, 140, Fm", { title: "prod", bpm: 140, key: "Fm" }],
  ["Slow 40", { title: "Slow", bpm: 40, key: null }],
  ["Fast 300bpm", { title: "Fast", bpm: 300, key: null }],
])("parseCaption(%j)", (text, out) => expect(parseCaption(text)).toEqual(out));

// Same table as kaportfolio/lib/cx/text.test.ts.
test.each([
  ["Fm", "Fm"], ["f#m", "F#m"], ["F minor", "Fm"], ["F# min", "F#m"], ["Bb", "Bb"],
  ["Ebmaj", "Eb"], ["A major", "A"], ["C♯m", "C#m"], ["D♭", "Db"], ["H", null], ["Fmm", null],
])("normalizeKey(%j)", (i, o) => expect(normalizeKey(i)).toBe(o));

test.each([["late_night_v3.wav", "Late night v3"], ["BOUNCE-final  mix.mp3", "BOUNCE final mix"], [".wav", "Untitled"]])(
  "titleFromFilename(%j)", (i, o) => expect(titleFromFilename(i)).toBe(o));

test("titles fit the site's 100 characters, counting emoji and accents as one", () => {
  const exact = "é".repeat(100);
  expect(fitTitle(`  ${exact}  `)).toBe(exact);
  const long = fitTitle("🎧".repeat(150));
  expect([...long]).toHaveLength(100);
  expect(long.endsWith("…")).toBe(true);
  expect(fitTitle(`${"a".repeat(98)} bcd`)).toBe(`${"a".repeat(98)}…`);
  expect(fitTitle("Short")).toBe("Short");
});
