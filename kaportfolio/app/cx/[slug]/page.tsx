import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Contact from "@/components/Contact";
import CxConsole from "@/components/cx/CxConsole";
import PageTransition from "@/components/PageTransition";
import { getPublishedTracks } from "@/lib/cx/tracks";

// Slugs are only known at request time (the image builds without a database), so the layout's nav, which reads the
// path, can't be part of a prerendered shell here: this route may block. It still streams, the list in <Suspense>.
export const instant = false;

/** The published tracks and the one this link is for, read at request time; an unknown or draft slug is a 404. */
async function load(slug: string) {
  await connection();
  const tracks = await getPublishedTracks();
  const track = tracks.find((t) => t.slug === slug);
  if (!track) notFound();
  return { tracks, track };
}

export async function generateMetadata({ params }: PageProps<"/cx/[slug]">): Promise<Metadata> {
  const { track } = await load((await params).slug);
  const title = `${track.title} · _CX`;
  const description = [track.kind === "released" ? "Released" : "Unreleased", track.bpm != null && `${track.bpm} BPM`, track.key, "kapas"]
    .filter(Boolean)
    .join(" · ");
  // The image is named here, not inherited from the opengraph-image file, because only this can carry the title as alt text.
  const image = { url: `/cx/${encodeURIComponent(track.slug)}/opengraph-image`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    openGraph: { title, description, siteName: "kapas", type: "website", images: [image] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

/** A shared link: the same console, with this track on the meter, ready to play. */
export default function TrackPage({ params }: PageProps<"/cx/[slug]">) {
  return (
    <PageTransition>
      <main>
        <section data-surface="night" className="on-night min-h-svh bg-night px-page pt-24 pb-24 text-paper md:pt-36 md:pb-32">
          <h1 className="sr-only">_CX</h1>
          <Suspense fallback={<div className="min-h-[70svh]" />}>
            <Console params={params} />
          </Suspense>
        </section>
        <Contact />
      </main>
    </PageTransition>
  );
}

async function Console({ params }: Pick<PageProps<"/cx/[slug]">, "params">) {
  const { tracks, track } = await load((await params).slug);
  return <CxConsole tracks={tracks} initialId={track.id} />;
}
