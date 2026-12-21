import fs from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { PREVIEW_CACHE, renderCardOf } from "@/lib/cx/card-image";
import { pickFeatured } from "@/lib/cx/featured";
import { getPublishedTracks, getTrack } from "@/lib/cx/tracks";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "_CX · kapas";

/** The preview of /cx: the card of the featured track, or the site's own image while nothing is published. */
export default async function Image() {
  await connection(); // nothing here may touch the database during `next build`
  const featured = pickFeatured(await getPublishedTracks());
  const track = featured && (await getTrack(featured.id));
  if (track) return renderCardOf(track);
  const site = await fs.readFile(path.join(process.cwd(), "app/opengraph-image.png"));
  return new Response(new Uint8Array(site), { headers: { "content-type": "image/png", "cache-control": PREVIEW_CACHE } });
}
