import { timingSafeEqual } from "node:crypto";
import { parseBpm } from "@/lib/cx/text";
import { TrackError } from "./http";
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

export const INTERNAL_UPLOAD_MAX_BYTES = 1_073_741_824;

function decodeHeader(request: Request, name: string): string | null {
  const raw = request.headers.get(name);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new TrackError("invalid", `The ${name} header is not correctly encoded.`);
  }
}

/** The body and metadata of an upload from the bot (the admin sends only the name and type); text headers are encodeURIComponent-encoded. */
export function readUpload(request: Request) {
  const filename = decodeHeader(request, "x-filename");
  if (!filename) throw new TrackError("invalid", "The x-filename header is missing.");
  if (!request.body) throw new TrackError("invalid", "The request has no file.");
  const rawBpm = request.headers.get("x-bpm")?.trim();
  const bpm = rawBpm ? parseBpm(rawBpm) : null;
  if (rawBpm && bpm == null) throw new TrackError("invalid", "BPM must be a whole number between 40 and 300.");
  return {
    body: request.body,
    filename,
    mime: request.headers.get("x-mime") || null,
    title: decodeHeader(request, "x-title"),
    bpm,
    key: request.headers.get("x-key") || null,
    discordChannelId: request.headers.get("x-discord-channel-id") || null,
    discordMessageId: request.headers.get("x-discord-message-id") || null,
    maxBytes: INTERNAL_UPLOAD_MAX_BYTES,
  };
}
