import { stat } from "node:fs/promises";
import { canListen, isAdminRequest } from "@/lib/cx/access";
import { isSignedRequest } from "@/lib/cx/sign";
import { audioMime, ifExists, liveOriginalFile, readStream } from "@/lib/cx/storage";
import { getTrack, recordDownload } from "@/lib/cx/tracks";

type Context = { params: Promise<{ id: string }> };

/**
 * `attachment` with both names: `filename` in plain ASCII for old clients (accents dropped, anything else
 * outside printable ASCII, `"` and `\` as `_`), `filename*` with the real name, percent-encoded as RFC 8187 asks:
 * encodeURIComponent leaves `'()*` as they are, which that grammar doesn't allow (every name has "(kapas)").
 */
function attachment(name: string): string {
  const ascii = name.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\x20-\x7e]|["\\]/gu, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The live version's original upload as "<title> (kapas).<ext>", for a signed link from /download. Counts a download. */
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isSignedRequest(request, `/api/cx/${id}/file`)) return Response.json({ error: "forbidden" }, { status: 403 });
  const track = await getTrack(id);
  const original = track && canListen(track, await isAdminRequest()) ? await liveOriginalFile(track) : null;
  const info = original ? await ifExists(stat(original.file)) : null;
  if (!track || !original || !info) return Response.json({ error: "not_found" }, { status: 404 });

  if (request.method !== "HEAD") await recordDownload(track.id);
  return new Response(readStream(original.file), {
    headers: {
      "content-type": audioMime(original.ext),
      "content-length": String(info.size),
      "content-disposition": attachment(`${track.title} (kapas).${original.ext}`),
      "cache-control": "no-store",
    },
  });
}
