import { stat } from "node:fs/promises";
import path from "node:path";
import { canListen, isAdminRequest } from "@/lib/cx/access";
import { isSignedRequest } from "@/lib/cx/sign";
import { hlsDir, ifExists, readStream } from "@/lib/cx/storage";
import { getTrack } from "@/lib/cx/tracks";

type Context = { params: Promise<{ id: string; version: string; file: string }> };

/** Only segment names reach the disk: nothing else of the HLS folder (the key, the playlist) is served from here. */
const SEGMENT = /^seg_\d{3,}\.ts$/;

/** An encrypted segment of the live version, for a signed URL from the playlist. */
export async function GET(request: Request, { params }: Context) {
  const { id, version, file } = await params;
  if (!isSignedRequest(request, `/api/cx/${id}/v/${version}/seg/${file}`)) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!SEGMENT.test(file)) return Response.json({ error: "not_found" }, { status: 404 });
  const track = await getTrack(id);
  // An older version's URL gives 404: the player then reloads the playlist.
  if (!track || !canListen(track, await isAdminRequest()) || version !== String(track.liveVersion)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const segment = path.join(hlsDir(track.id, track.liveVersion!), file);
  const info = await ifExists(stat(segment));
  if (!info) return Response.json({ error: "not_found" }, { status: 404 });
  return new Response(readStream(segment), {
    headers: { "content-type": "video/mp2t", "content-length": String(info.size), "cache-control": "private, max-age=21600" },
  });
}
