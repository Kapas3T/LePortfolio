import type { PublicTrack } from "./types";

/** `tracks` are newest first: the newest unreleased one wins, else the newest. */
export function pickFeatured(tracks: PublicTrack[]): PublicTrack | null {
  return tracks.find((t) => t.kind === "unreleased") ?? tracks[0] ?? null;
}
