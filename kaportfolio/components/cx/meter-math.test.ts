import { expect, test } from "vitest";
import { barHeights, litOffset, timeAtX } from "./meter-math";

test("bars follow the loudest part of each slice, silent ones stay visible", () => {
  expect(barHeights([0, 0, 1, 0.5], 2)).toEqual([0.06, 1]);
});

test("a click maps x to time, clamped to the track", () => {
  expect(timeAtX(150, 300, 200)).toBe(100);
  expect(timeAtX(-5, 300, 200)).toBe(0);
  expect(timeAtX(999, 300, 200)).toBe(200);
});

test("the lit layer is fully hidden at 0 and fully shown at 1", () => {
  expect(litOffset(0)).toBe(-100);
  expect(litOffset(0.25)).toBe(-75);
  expect(litOffset(1)).toBe(0);
});
