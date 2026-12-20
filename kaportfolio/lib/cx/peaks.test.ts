import { expect, test } from "vitest";
import { downsample } from "./peaks";

test("downsample keeps the loudest value of each bucket", () => {
  expect(downsample([0.1, 0.9, 0.2, 0.4, 0.3, 0.8], 3)).toEqual([0.9, 0.4, 0.8]);
  expect(downsample([0.5, 0.2], 4)).toEqual([0.5, 0.5, 0.2, 0.2]);
  expect(downsample([], 4)).toEqual([0, 0, 0, 0]);
});
