import { afterEach, expect, test, vi } from "vitest";
import type { PublicTrack } from "@/lib/cx/types";
import { setMediaMetadata } from "./mediaSession";

afterEach(() => vi.unstubAllGlobals());

const track = (publishedAt: string | null): PublicTrack => ({
  id: "a1b2c3d4-0000-4000-8000-000000000000",
  slug: "late-night",
  title: "Late night",
  bpm: null,
  key: null,
  kind: "unreleased",
  spotifyUrl: null,
  soundcloudUrl: null,
  downloadMode: "stream_only",
  durationMs: 8000,
  peaks: [],
  hasCover: false,
  version: 1,
  publishedAt,
});

/** A browser with Media Session; returns what the page set. */
function mediaSession() {
  const media: { metadata: MediaMetadataInit | null } = { metadata: null };
  vi.stubGlobal("navigator", { mediaSession: media });
  vi.stubGlobal("MediaMetadata", class { constructor(init: MediaMetadataInit) { Object.assign(this, init); } });
  return media;
}

test("a published track shows its preview image as the artwork", () => {
  const media = mediaSession();
  setMediaMetadata(track("2026-12-20T10:00:00.000Z"));
  expect(media.metadata).toMatchObject({ title: "Late night", artwork: [{ src: "/cx/late-night/opengraph-image" }] });
});

test("a draft (the admin listening) asks for no artwork: it has no preview image", () => {
  const media = mediaSession();
  setMediaMetadata(track(null));
  expect(media.metadata).toMatchObject({ title: "Late night", artwork: [] });
});
