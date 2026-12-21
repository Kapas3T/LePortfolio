import { expect, test } from "vitest";
import { countsAsPlay } from "./playCount";

const base = { listened: 0, counted: false, ended: false, trackSeconds: 240, rate: 1 };

test("the end of a long track after a few seconds is not a play", () => {
  expect(countsAsPlay({ ...base, listened: 5, ended: true })).toBe(false);
});
test("the end of a long track after 31 s of listening is a play", () => {
  expect(countsAsPlay({ ...base, listened: 31, ended: true })).toBe(true);
});
test("a track shorter than 30 s of listening counts at its end", () => {
  expect(countsAsPlay({ ...base, trackSeconds: 20, listened: 4, ended: true })).toBe(true);
  // 25 s slowed to 0.7 lasts 35.7 s: it is not a short track any more.
  expect(countsAsPlay({ ...base, trackSeconds: 25, rate: 0.7, listened: 10, ended: true })).toBe(false);
});
test("30 s reached mid-track counts once only", () => {
  let counted = false;
  let counts = 0;
  for (const [listened, ended] of [[10, false], [29.9, false], [30, false], [31, false], [60, false], [61, true]] as const) {
    if (countsAsPlay({ ...base, listened, ended, counted })) {
      counted = true;
      counts++;
    }
  }
  expect(counts).toBe(1);
});
