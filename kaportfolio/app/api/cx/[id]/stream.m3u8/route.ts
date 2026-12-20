import { readFile } from "node:fs/promises";
import path from "node:path";
import { canListen, isAdminRequest } from "@/lib/cx/access";
import { signPath } from "@/lib/cx/sign";
import { hlsDir, ifExists } from "@/lib/cx/storage";
import { getTrack } from "@/lib/cx/tracks";

type Context = { params: Promise<{ id: string }> };

const KEY_TTL = 600;
const SEGMENT_TTL = 21_600;

/** The live version's playlist, its key and segment names replaced by signed URLs made for this request. */
export async function GET(_request: Request, { params }: Context) {
  const track = await getTrack((await params).id);
  if (!track || !canListen(track, await isAdminRequest())) return Response.json({ error: "not_found" }, { status: 404 });
  const live = track.liveVersion!;
  const stored = await ifExists(readFile(path.join(hlsDir(track.id, live), "index.m3u8"), "utf8"));
  if (stored == null) return Response.json({ error: "not_found" }, { status: 404 });

  const base = `/api/cx/${track.id}/v/${live}`;
  const body = stored
    .replaceAll('URI="key"', `URI="${signPath(`${base}/key`, KEY_TTL)}"`)
    .replace(/^seg_\d{3,}\.ts$/gm, (segment) => signPath(`${base}/seg/${segment}`, SEGMENT_TTL));
  return new Response(body, {
    headers: { "content-type": "application/vnd.apple.mpegurl", "cache-control": "no-store" },
  });
}
