import path from "node:path";
import { expect, test } from "vitest";
import { testMediaDir } from "./fixtures";

test("test helpers only ever delete a .test-media folder", () => {
  expect(testMediaDir("./.test-media")).toBe(path.resolve(".test-media"));
  expect(() => testMediaDir("/srv/kapas/media")).toThrow(/\.test-media/);
  expect(() => testMediaDir("./media")).toThrow();
  expect(() => testMediaDir("./.test-media/..")).toThrow();
});
