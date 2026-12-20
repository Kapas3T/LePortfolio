import { expect, test } from "vitest";
import { signPath, verifySignature } from "./sign";

test("a signed path verifies until it expires", () => {
  const url = new URL(signPath("/api/cx/a/v/1/key", 600, 1_000_000), "http://x");
  const [e, s] = [url.searchParams.get("e"), url.searchParams.get("s")];
  expect(verifySignature("/api/cx/a/v/1/key", e, s, 1_000_000 + 599_000)).toBe(true);
  expect(verifySignature("/api/cx/a/v/1/key", e, s, 1_000_000 + 601_000)).toBe(false);
  expect(verifySignature("/api/cx/b/v/1/key", e, s, 1_000_000)).toBe(false);
  expect(verifySignature("/api/cx/a/v/1/key", e, "x" + s?.slice(1), 1_000_000)).toBe(false);
  expect(verifySignature("/api/cx/a/v/1/key", null, s, 1_000_000)).toBe(false);
});

test("malformed values return false instead of throwing", () => {
  const url = new URL(signPath("/p", 600, 1_000_000), "http://x");
  const s = url.searchParams.get("s");
  const e = url.searchParams.get("e");
  expect(verifySignature("/p", "abc", s, 1_000_000)).toBe(false);
  expect(verifySignature("/p", e, "short", 1_000_000)).toBe(false);
  expect(verifySignature("/p", e, "", 1_000_000)).toBe(false);
  expect(verifySignature("/p", e, s + "AAAA", 1_000_000)).toBe(false);
  expect(verifySignature("/p", e, null, 1_000_000)).toBe(false);
});
