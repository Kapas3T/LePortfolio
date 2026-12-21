import { notFound } from "next/navigation";
import { connection } from "next/server";
import { renderCardOf } from "@/lib/cx/card-image";
import { getPublishedTracks, getTrack } from "@/lib/cx/tracks";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The link preview of one track. An unknown or unpublished slug is a 404. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  await connection(); // nothing here may touch the database during `next build`
  const { slug } = await params;
  const published = (await getPublishedTracks()).find((t) => t.slug === slug);
  const track = published && (await getTrack(published.id));
  if (!track) notFound();
  return renderCardOf(track);
}
