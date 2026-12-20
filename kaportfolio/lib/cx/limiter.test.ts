import { expect, test } from "vitest";
import { AttemptLimiter, limitAddress } from "./limiter";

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

test("a right code doesn't lift a lock in force", () => {
  let now = 0;
  const l = new AttemptLimiter({ now: () => now });
  for (let i = 0; i < 5; i++) l.fail("k");
  l.clear("k");
  expect(l.check("k").locked).toBe(true);
  now = 900_000;
  expect(l.check("k").locked).toBe(false);
});

test("with a window, failures older than the window are forgotten", () => {
  let now = 0;
  const l = new AttemptLimiter({ max: 3, windowMs: 900_000, now: () => now });
  l.fail("track"); l.fail("track");
  now = 900_000;
  expect(l.check("track").remaining).toBe(3);
  l.fail("track"); l.fail("track");
  now = 1_000_000;
  expect(l.fail("track")).toEqual({ locked: true, remaining: 0, retryAfterMs: 900_000 });
});

test("limits apply to an IPv4 address, or to the /64 of an IPv6 one", () => {
  expect(limitAddress("203.0.113.9")).toBe("203.0.113.9");
  expect(limitAddress("::ffff:203.0.113.9")).toBe("203.0.113.9");
  expect(limitAddress("::ffff:cb00:7109")).toBe("203.0.113.9");
  expect(limitAddress("2001:db8:1:2::a")).toBe("2001:db8:1:2::/64");
  expect(limitAddress("2001:DB8:1:2:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
  expect(limitAddress("2001:db8::1")).toBe("2001:db8:0:0::/64");
  expect(limitAddress("::1")).toBe("0:0:0:0::/64");
  expect(limitAddress("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  expect(limitAddress("64:ff9b::203.0.113.9")).toBe("64:ff9b:0:0::/64");
  expect(limitAddress("local")).toBe("local");
});
