import { getTrack, recordPlay } from "@/lib/cx/tracks";

type Context = { params: Promise<{ id: string }> };

/** The player reports a play (after 30 s, or at the end of a shorter track). Only published tracks count; the answer is always 204. */
export async function POST(_request: Request, { params }: Context) {
  const track = await getTrack((await params).id);
  if (track?.status === "published" && track.liveVersion != null) await recordPlay(track.id);
  return new Response(null, { status: 204 });
}
