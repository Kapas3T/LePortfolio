import type { Track } from "@/lib/db/schema";

/** Whether the request comes from the admin's session. There are no sessions yet: nobody is admin. */
export async function isAdminRequest(): Promise<boolean> {
  return false;
}

/** A version is live, and the track is published (drafts are for the admin only). */
export function canListen(track: Track, isAdmin: boolean): boolean {
  return track.liveVersion != null && (track.status === "published" || isAdmin);
}

/** The max-quality file is streamed in open mode only; the admin hears it in every mode. */
export function canStreamHq(track: Track, isAdmin: boolean): boolean {
  return canListen(track, isAdmin) && (track.downloadMode === "open" || isAdmin);
}
