import { stat } from "node:fs/promises";
import path from "node:path";
import { canStreamHq, isAdminRequest } from "@/lib/cx/access";
import { parseRange } from "@/lib/cx/range";
import { audioMime, hqFile, ifExists, readStream } from "@/lib/cx/storage";
import { getTrack } from "@/lib/cx/tracks";

type Context = { params: Promise<{ id: string }> };

/**
 * The live version's max-quality file, with byte ranges so the player can seek. The player adds `?v=<live version>`
 * so a new version gets a new cache entry; the query is not read: what is served is always the live version.
 */
export async function GET(request: Request, { params }: Context) {
  const track = await getTrack((await params).id);
  const file = track && canStreamHq(track, await isAdminRequest()) ? hqFile(track) : null;
  const info = file ? await ifExists(stat(file)) : null;
  if (!file || !info) return Response.json({ error: "not_found" }, { status: 404 });

  const size = info.size;
  const range = parseRange(request.headers.get("range"), size);
  if (range === "invalid") {
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}`, "accept-ranges": "bytes" } });
  }
  const headers = {
    "content-type": audioMime(path.extname(file).slice(1)),
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=3600",
  };
  if (range === "none") {
    return new Response(readStream(file), { headers: { ...headers, "content-length": String(size) } });
  }
  return new Response(readStream(file, range), {
    status: 206,
    headers: {
      ...headers,
      "content-length": String(range.end - range.start + 1),
      "content-range": `bytes ${range.start}-${range.end}/${size}`,
    },
  });
}
