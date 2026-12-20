import { createTrack, getTrackByDiscordMessage, toInternalTrack } from "@/lib/cx/tracks";
import { errorResponse, TrackError } from "@/lib/server/http";
import { readUpload, rejectInternal } from "@/lib/server/internal";

export async function GET(request: Request) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    const messageId = new URL(request.url).searchParams.get("discordMessageId");
    if (!messageId) throw new TrackError("invalid", "The discordMessageId parameter is missing.");
    const track = await getTrackByDiscordMessage(messageId);
    if (!track) throw new TrackError("not_found", "No track matches this message.");
    return Response.json(toInternalTrack(track));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    const track = await createTrack(readUpload(request));
    return Response.json(toInternalTrack(track), { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
