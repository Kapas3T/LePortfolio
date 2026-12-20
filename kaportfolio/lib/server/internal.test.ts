import { expect, test, vi } from "vitest";
import { rejectInternal, clientIp } from "./internal";
import { TrackError, errorResponse } from "./http";

test("the internal API refuses requests that came through Cloudflare, even with the token", () => {
  const ok = { authorization: "Bearer test-internal-token" };
  expect(rejectInternal(new Request("http://web/api/internal/tracks", { headers: ok }))).toBeNull();
  expect(rejectInternal(new Request("http://web/x", { headers: { ...ok, "cf-connecting-ip": "1.2.3.4" } }))?.status).toBe(403);
  expect(rejectInternal(new Request("http://web/x", { headers: { authorization: "Bearer nope" } }))?.status).toBe(401);
  expect(rejectInternal(new Request("http://web/x"))?.status).toBe(401);
});

test("clientIp prefers cf-connecting-ip, then the first x-forwarded-for", () => {
  expect(clientIp(new Request("http://x", { headers: { "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" } }))).toBe("1.1.1.1");
  expect(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "2.2.2.2, 3.3.3.3" } }))).toBe("2.2.2.2");
  expect(clientIp(new Request("http://x"))).toBe("local");
});

test("errorResponse maps TrackError codes and hides other errors", async () => {
  const cases = [["not_found", 404], ["invalid", 400], ["not_ready", 409], ["too_large", 413], ["not_audio", 415]] as const;
  for (const [code, status] of cases) {
    const r = errorResponse(new TrackError(code, "msg"));
    expect(r.status).toBe(status);
    expect(await r.json()).toEqual({ error: code, message: "msg" });
  }
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const r = errorResponse(new Error("secret db detail"));
  expect(r.status).toBe(500);
  expect(await r.json()).toEqual({ error: "internal" });
  expect(spy).toHaveBeenCalled();
  spy.mockRestore();
});
