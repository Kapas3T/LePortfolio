import { addVersion, toInternalTrack } from "@/lib/cx/tracks";
import { errorResponse } from "@/lib/server/http";
import { readUpload, rejectInternal } from "@/lib/server/internal";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    const { body, filename, mime, maxBytes } = readUpload(request);
    const track = await addVersion((await params).id, { body, filename, mime, maxBytes });
    return Response.json(toInternalTrack(track));
  } catch (e) {
    return errorResponse(e);
  }
}
