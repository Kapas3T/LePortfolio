import { expect, test } from "vitest";
import { AttemptLimiter } from "./limiter";

test("five wrong codes lock a visitor out of one track for 15 minutes", () => {
  let now = 0;
  const l = new AttemptLimiter({ now: () => now });
  for (let i = 0; i < 4; i++) expect(l.fail("t:ip").locked).toBe(false);
  expect(l.fail("t:ip")).toEqual({ locked: true, remaining: 0, retryAfterMs: 900_000 });
  expect(l.check("t:other-ip").locked).toBe(false);
  now = 899_999; expect(l.check("t:ip").locked).toBe(true);
  now = 900_000; expect(l.check("t:ip")).toEqual({ locked: false, remaining: 5, retryAfterMs: 0 });
});
test("a right code clears earlier failures", () => {
  const l = new AttemptLimiter();
  l.fail("k"); l.clear("k");
  expect(l.check("k").remaining).toBe(5);
});
