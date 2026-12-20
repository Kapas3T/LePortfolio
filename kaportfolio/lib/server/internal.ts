import { timingSafeEqual } from "node:crypto";
import { env } from "./env";

export function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "local"
  );
}

function sameToken(given: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(env.internalToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Guard for /api/internal/*: null means allowed. The bot reaches the app on the
 * private network, so anything that came through Cloudflare is refused. */
export function rejectInternal(request: Request): Response | null {
  if (request.headers.has("cf-connecting-ip")) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!sameToken(token)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return null;
}
