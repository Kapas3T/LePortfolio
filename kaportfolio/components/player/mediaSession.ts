import type { PublicTrack } from "@/lib/cx/types";

/** What the lock screen, the media keys and the OS media controls can do. */
export type MediaHandlers = {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  previous: () => void;
  /** null hides the button: there is nothing after this track. */
  next: (() => void) | null;
};

const session = () => (typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null);

/** The track's preview image is the artwork; a draft (the admin listening) has none yet, so none is asked for. */
export function setMediaMetadata(track: PublicTrack): void {
  const media = session();
  if (!media || typeof MediaMetadata === "undefined") return;
  media.metadata = new MediaMetadata({
    title: track.title,
    artist: "kapas",
    album: "_CX",
    artwork: track.publishedAt ? [{ src: `/cx/${track.slug}/opengraph-image`, sizes: "1200x630", type: "image/png" }] : [],
  });
}

/** Registers the handlers, or removes them all with null. */
export function setMediaHandlers(handlers: MediaHandlers | null): void {
  const media = session();
  if (!media) return;
  const next = handlers?.next;
  const actions: [MediaSessionAction, MediaSessionActionHandler | null][] = [
    ["play", handlers && (() => handlers.play())],
    ["pause", handlers && (() => handlers.pause())],
    ["seekto", handlers && ((details) => details.seekTime != null && handlers.seekTo(details.seekTime))],
    ["previoustrack", handlers && (() => handlers.previous())],
    ["nexttrack", next ? () => next() : null],
  ];
  for (const [action, handler] of actions) {
    try {
      media.setActionHandler(action, handler);
    } catch {
      // This browser does not know the action.
    }
  }
}
