import { canListen, isAdminRequest } from "@/lib/cx/access";
import { codeLimiter } from "@/lib/cx/limiter";
import { signPath } from "@/lib/cx/sign";
import { getTrack } from "@/lib/cx/tracks";
import { clientIp } from "@/lib/server/internal";

type Context = { params: Promise<{ id: string }> };

const LINK_TTL = 60;

/** The `code` of a `{ code?: string }` body; anything else (no body, not JSON) is no code. */
async function readCode(request: Request): Promise<string | undefined> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && "code" in body && typeof body.code === "string") return body.code;
  } catch {
    // Not JSON: no code.
  }
  return undefined;
}

/** Checks the code in code mode, then hands out a one-minute link to the file. */
export async function POST(request: Request, { params }: Context) {
  const track = await getTrack((await params).id);
  if (!track || !canListen(track, await isAdminRequest())) return Response.json({ error: "not_found" }, { status: 404 });
  if (track.downloadMode === "stream_only") return Response.json({ error: "not_downloadable" }, { status: 403 });

  if (track.downloadMode === "code") {
    const key = `${track.id}:${clientIp(request)}`;
    const state = codeLimiter.check(key);
    if (state.locked) return Response.json({ error: "locked", retryAfterMs: state.retryAfterMs }, { status: 429 });
    const code = await readCode(request);
    if (code !== track.downloadCode) {
      const after = codeLimiter.fail(key);
      if (after.locked) return Response.json({ error: "locked", retryAfterMs: after.retryAfterMs }, { status: 429 });
      return Response.json({ error: "wrong_code", remaining: after.remaining }, { status: 401 });
    }
    codeLimiter.clear(key);
  }
  return Response.json({ url: signPath(`/api/cx/${track.id}/file`, LINK_TTL) });
}
