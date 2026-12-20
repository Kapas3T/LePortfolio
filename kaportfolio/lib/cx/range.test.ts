import { expect, test } from "vitest";
import { parseRange } from "./range";

test.each([
  [null, 1000, "none"], ["bytes=0-1", 1000, { start: 0, end: 1 }], ["bytes=500-", 1000, { start: 500, end: 999 }],
  ["bytes=-100", 1000, { start: 900, end: 999 }], ["bytes=0-5000", 1000, { start: 0, end: 999 }],
  ["bytes=1000-", 1000, "invalid"], ["bytes=5-2", 1000, "invalid"], ["bytes=0-1,4-5", 1000, "invalid"], ["items=0-1", 1000, "invalid"],
])("parseRange(%j, %j)", (h, size, out) => expect(parseRange(h, size)).toEqual(out));
