import { expect, test } from "vitest";
import { routeTone } from "./Nav";

test("the sound pages and the admin start night, every other page day", () => {
  for (const path of ["/cx", "/cx/late-night", "/admin", "/admin/login"]) expect(routeTone(path)).toBe("night");
  for (const path of ["/", "/code", "/cxx", "/administrator", "/code/cx"]) expect(routeTone(path)).toBe("day");
});
