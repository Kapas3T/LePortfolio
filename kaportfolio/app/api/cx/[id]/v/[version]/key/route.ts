import { readFile } from "node:fs/promises";
import path from "node:path";
import { canListen, isAdminRequest } from "@/lib/cx/access";
import { isSignedRequest } from "@/lib/cx/sign";
import { hlsDir, ifExists } from "@/lib/cx/storage";
import { getTrack } from "@/lib/cx/tracks";

type Context = { params: Promise<{ id: string; version: string }> };

/** The AES-128 key of the live version, for a signed URL from the playlist. Never cached. */
export async function GET(request: Request, { params }: Context) {
  const { id, version } = await params;
  if (!isSignedRequest(request, `/api/cx/${id}/v/${version}/key`)) return Response.json({ error: "forbidden" }, { status: 403 });
  const track = await getTrack(id);
  // An older version's URL gives 404: the player then reloads the playlist.
  if (!track || !canListen(track, await isAdminRequest()) || version !== String(track.liveVersion)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const key = await ifExists(readFile(path.join(hlsDir(track.id, track.liveVersion!), "key.bin")));
  if (!key) return Response.json({ error: "not_found" }, { status: 404 });
  return new Response(new Uint8Array(key), {
    headers: { "content-type": "application/octet-stream", "cache-control": "no-store" },
  });
}
