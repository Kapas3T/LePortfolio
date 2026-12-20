import { canListen, isAdminRequest } from "@/lib/cx/access";
import { codeLimiter, limitAddress, trackCodeLimiter, type LimitState } from "@/lib/cx/limiter";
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

/** A 429 when any of the limits is locked, with the longest wait; null otherwise. */
const lockedResponse = (...states: LimitState[]) => {
  const retryAfterMs = Math.max(0, ...states.filter((s) => s.locked).map((s) => s.retryAfterMs));
  return retryAfterMs > 0 ? Response.json({ error: "locked", retryAfterMs }, { status: 429 }) : null;
};

/**
 * Checks the code in code mode, then hands out a one-minute link to the file. The code is read first; checking the
 * limits, comparing and counting then run with no `await` in between, so concurrent guesses can't slip past a lock.
 */
export async function POST(request: Request, { params }: Context) {
  const track = await getTrack((await params).id);
  if (!track || !canListen(track, await isAdminRequest())) return Response.json({ error: "not_found" }, { status: 404 });
  if (track.downloadMode === "stream_only") return Response.json({ error: "not_downloadable" }, { status: 403 });

  if (track.downloadMode === "code") {
    const code = await readCode(request);
    const visitor = `${track.id}:${limitAddress(clientIp(request))}`;
    const refused = lockedResponse(codeLimiter.check(visitor), trackCodeLimiter.check(track.id));
    if (refused) return refused;
    if (code !== track.downloadCode) {
      const after = codeLimiter.fail(visitor);
      return lockedResponse(after, trackCodeLimiter.fail(track.id))
        ?? Response.json({ error: "wrong_code", remaining: after.remaining }, { status: 401 });
    }
    codeLimiter.clear(visitor);
  }
  return Response.json({ url: signPath(`/api/cx/${track.id}/file`, LINK_TTL) });
}
