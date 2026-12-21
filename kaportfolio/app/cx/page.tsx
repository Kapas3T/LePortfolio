import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import Contact from "@/components/Contact";
import CxConsole from "@/components/cx/CxConsole";
import PageTransition from "@/components/PageTransition";
import { pickFeatured } from "@/lib/cx/featured";
import { getPublishedTracks } from "@/lib/cx/tracks";

const description = "The sound stuff of kapas: the latest unreleased tracks and the releases, with BPM and key.";

export const metadata: Metadata = {
  title: "_CX",
  description,
  // Replaces the layout's openGraph whole; the preview image is still inherited.
  openGraph: { title: "_CX", description, siteName: "kapas", type: "website" },
};

/** The sound side: the newest unreleased track on the big meter, then every published sound. */
export default function CxPage() {
  return (
    <PageTransition>
      <main>
        <section data-surface="night" className="on-night min-h-svh bg-night px-page pt-24 pb-24 text-paper md:pt-36 md:pb-32">
          <h1 className="sr-only">_CX</h1>
          <Suspense fallback={<div className="min-h-[70svh]" />}>
            <Console />
          </Suspense>
        </section>
        <Contact />
      </main>
    </PageTransition>
  );
}

// Rendered at request time: the image builds without a database, and the list is cached with its tag.
async function Console() {
  await connection();
  const tracks = await getPublishedTracks();
  return <CxConsole tracks={tracks} initialId={pickFeatured(tracks)?.id ?? null} />;
}
