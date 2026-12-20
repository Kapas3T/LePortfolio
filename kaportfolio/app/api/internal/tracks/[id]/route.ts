import { deleteTrack, getTrack, toInternalTrack, updateTrack } from "@/lib/cx/tracks";
import type { TrackPatch } from "@/lib/cx/types";
import { errorResponse, TrackError } from "@/lib/server/http";
import { rejectInternal } from "@/lib/server/internal";

type Context = { params: Promise<{ id: string }> };

const PATCH_KEYS = ["title", "bpm", "key", "spotifyUrl", "soundcloudUrl", "downloadMode", "downloadCode", "status"] as const;

async function readPatch(request: Request): Promise<TrackPatch> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new TrackError("invalid", "The request body must be valid JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new TrackError("invalid", "The request body must be a JSON object.");
  }
  const source = body as Record<string, unknown>;
  return Object.fromEntries(PATCH_KEYS.filter((k) => k in source).map((k) => [k, source[k]])) as TrackPatch;
}

export async function GET(request: Request, { params }: Context) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    const track = await getTrack((await params).id);
    if (!track) throw new TrackError("not_found", "This track doesn't exist.");
    return Response.json(toInternalTrack(track));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    const track = await updateTrack((await params).id, await readPatch(request));
    return Response.json(toInternalTrack(track));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const rejected = rejectInternal(request);
  if (rejected) return rejected;
  try {
    await deleteTrack((await params).id);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
