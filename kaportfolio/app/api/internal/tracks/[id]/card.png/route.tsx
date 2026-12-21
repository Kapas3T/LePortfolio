import { renderCardOf } from "@/lib/cx/card-image";
import { getTrack } from "@/lib/cx/tracks";
import { errorResponse, TrackError } from "@/lib/server/http";
import { rejectInternal } from "@/lib/server/internal";

/** The card the bot shows for a track: the preview image, drafts included. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    const track = await getTrack((await params).id);
    if (!track) throw new TrackError("not_found", "This track doesn't exist.");
    return await renderCardOf(track, "no-store");
  } catch (e) {
    return errorResponse(e);
  }
}
