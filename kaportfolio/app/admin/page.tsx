import type { Metadata } from "next";
import { Suspense } from "react";
import AdminTrackList, { type AdminTrack } from "@/components/admin/AdminTrackList";
import AdminUpload from "@/components/admin/AdminUpload";
import PageTransition from "@/components/PageTransition";
import { requireAdmin } from "@/lib/auth/session";
import { listTracks, toInternalTrack, toPublicTrack } from "@/lib/cx/tracks";
import type { PublicTrack } from "@/lib/cx/types";
import type { Track } from "@/lib/db/schema";
import { logout } from "./actions";

export const metadata: Metadata = {
  title: "Admin · kapas",
  robots: { index: false },
};

/** Where kapas manages every track: upload, listen, publish, set the download, edit, delete. */
export default function AdminPage() {
  return (
    <PageTransition>
      <main
        data-surface="night"
        className="on-night min-h-svh bg-night px-page pt-24 pb-24 text-paper [color-scheme:dark] md:pt-32 md:pb-32"
      >
        {/* The session and the tracks are read per request, so they sit behind Suspense. */}
        <Suspense fallback={<div className="min-h-[70svh]" />}>
          <Admin />
        </Suspense>
      </main>
    </PageTransition>
  );
}

/** What the player gets: nothing before a version is live. A draft says unpublished even if it was published once
 * (no public page, no preview image), so the player asks for no artwork. */
function playable(t: Track): PublicTrack | null {
  if (t.liveVersion == null) return null;
  const track = toPublicTrack(t);
  return t.status === "published" ? track : { ...track, publishedAt: null };
}

async function Admin() {
  await requireAdmin();
  const tracks: AdminTrack[] = (await listTracks()).map((t) => ({ info: toInternalTrack(t), playable: playable(t) }));
  const published = tracks.filter((t) => t.info.status === "published").length;
  const summary = [
    `${tracks.length} ${tracks.length === 1 ? "track" : "tracks"}`,
    `${published} published`,
    `${tracks.length - published} ${tracks.length - published === 1 ? "draft" : "drafts"}`,
  ].join(" · ");

  return (
    <>
      <div className="cx-rise flex items-baseline justify-between gap-6 [--rise:0]">
        <p className="text-[0.9375rem] font-semibold text-signal-night wdth-112">Admin</p>
        {/* A plain form: logging out works before the page's scripts have loaded. */}
        <form action={logout}>
          <button type="submit" className="text-[0.9375rem] font-medium transition-colors duration-300 wdth-112 hover:text-signal-night">
            Log out
          </button>
        </form>
      </div>
      {/* Takes the focus when the last track is deleted (tabIndex -1: reachable by script only). */}
      <h1 id="admin-title" tabIndex={-1} className="cx-rise mt-6 text-[clamp(2.5rem,5.6vw,5.5rem)] leading-[0.88] font-extrabold tracking-[-0.015em] wdth-125 [--rise:1]">
        Tracks
      </h1>
      <p className="cx-rise mt-3 text-[0.9375rem] text-dim-night tabular-nums wdth-112 [--rise:1]">{summary}</p>
      <div className="cx-rise [--rise:2]">
        <AdminUpload />
      </div>
      <AdminTrackList tracks={tracks} />
    </>
  );
}
