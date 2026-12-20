import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";

function mac(path: string, e: string): Buffer {
  return createHmac("sha256", env.signingSecret).update(`${path}:${e}`).digest();
}

/** `path?e=<unix seconds>&s=<base64url HMAC of "path:e">`. */
export function signPath(path: string, ttlSeconds: number, now = Date.now()): string {
  const e = String(Math.floor(now / 1000) + ttlSeconds);
  return `${path}?e=${e}&s=${mac(path, e).toString("base64url")}`;
}

/** Whether the request's `?e&s` sign `path`: the route rebuilds the path from its params. */
export function isSignedRequest(request: Request, path: string): boolean {
  const { searchParams } = new URL(request.url);
  return verifySignature(path, searchParams.get("e"), searchParams.get("s"));
}

export function verifySignature(path: string, e: string | null, s: string | null, now = Date.now()): boolean {
  if (!e || !s || !/^\d+$/.test(e)) return false;
  if (Number(e) * 1000 <= now) return false;
  const given = Buffer.from(s, "base64url");
  const expected = mac(path, e);
  // Only equal-length buffers can go through timingSafeEqual.
  return given.length === expected.length && timingSafeEqual(given, expected);
}
