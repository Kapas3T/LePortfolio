import { expect, test } from "vitest";
import { seekTarget } from "./seek";

test("a seek is clamped to the track", () => {
  expect(seekTarget(-5, 240)).toBe(0);
  expect(seekTarget(100, 240)).toBe(100);
  expect(seekTarget(300, 240)).toBe(240);
});
test("with no known end, only the start bounds it", () => {
  expect(seekTarget(100, 0)).toBe(100);
  expect(seekTarget(100, NaN)).toBe(100);
});
test("a time that is not a finite number is ignored", () => {
  expect(seekTarget(NaN, 240)).toBeNull();
  expect(seekTarget(Infinity, 240)).toBeNull();
  expect(seekTarget(-Infinity, 240)).toBeNull();
});
