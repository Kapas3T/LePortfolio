import type { PublicTrack } from "@/lib/cx/types";

/**
 * A reload is how the player gets fresh signed URLs: after a long pause (segments last 6 h,
 * the key 10 min) the old ones answer 403, and once the track has a new live version the
 * old version's files are gone (404). One reload per 30 s at most, so a track that really
 * is unavailable stops instead of looping.
 */
const RELOAD_EVERY_MS = 30_000;

/**
 * Points the audio element at the track and returns the function that detaches it again.
 * Open tracks stream the max-quality file, by a URL naming the live version: the answer is cached
 * for an hour, and a replaced file must not be served from (or mixed with) the old one's cache.
 * The others stream encrypted HLS, natively where the browser can (Safari), through hls.js
 * (loaded only then) elsewhere.
 * Native and hq set the source before the first await, so a play() right after still
 * counts as part of the user's tap.
 */
export async function attachSource(audio: HTMLAudioElement, track: PublicTrack, startAt: number): Promise<() => void> {
  const base = `/api/cx/${track.id}`;
  if (track.downloadMode === "open") return attachNative(audio, `${base}/hq?v=${track.version}`, startAt);
  if (audio.canPlayType("application/vnd.apple.mpegurl") !== "") return attachNative(audio, `${base}/stream.m3u8`, startAt);
  return attachHls(audio, `${base}/stream.m3u8`, startAt);
}

/**
 * Whether the listener means it to play, from play and pause events: an error or a reload
 * can flip the element's paused flag without either.
 */
function trackIntent(audio: HTMLAudioElement) {
  const intent = { playing: !audio.paused, stop: () => {} };
  const on = () => (intent.playing = true);
  const off = () => (intent.playing = false);
  audio.addEventListener("play", on);
  audio.addEventListener("pause", off);
  intent.stop = () => {
    audio.removeEventListener("play", on);
    audio.removeEventListener("pause", off);
  };
  return intent;
}

/** Stops for good: paused, and a pause event the player hears even if the browser had paused it already. */
function halt(audio: HTMLAudioElement) {
  if (audio.paused) audio.dispatchEvent(new Event("pause"));
  else audio.pause();
}

/** A play() that was refused (the autoplay policy, an unplayable source), not merely interrupted by a newer load or a pause. */
export const refused = (error: unknown) => !(error instanceof DOMException && error.name === "AbortError");

function attachNative(audio: HTMLAudioElement, url: string, startAt: number): () => void {
  const intent = trackIntent(audio);
  let lastReload = -Infinity;
  let seekTo = startAt;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const onMetadata = () => {
    if (seekTo > 0) audio.currentTime = seekTo;
    seekTo = 0;
  };

  // A media error: reload the same URL once, back at the same time; a second one in 30 s stops.
  const onError = () => {
    if (Date.now() - lastReload < RELOAD_EVERY_MS) {
      halt(audio);
      return;
    }
    lastReload = Date.now();
    seekTo = audio.currentTime;
    const resume = intent.playing;
    // After the error's own task, which goes on to reject pending play() calls,
    // a play() made from this handler included.
    retry = setTimeout(() => {
      audio.src = url;
      // Refused, the reload has failed: the element is left paused without a word, so say it.
      if (resume) audio.play().catch((error) => refused(error) && halt(audio));
    }, 0);
  };

  audio.addEventListener("loadedmetadata", onMetadata);
  audio.addEventListener("error", onError);
  audio.src = url;

  return () => {
    clearTimeout(retry);
    intent.stop();
    audio.removeEventListener("loadedmetadata", onMetadata);
    audio.removeEventListener("error", onError);
    audio.removeAttribute("src");
    audio.load();
  };
}

async function attachHls(audio: HTMLAudioElement, url: string, startAt: number): Promise<() => void> {
  const { default: Hls } = await import("hls.js");
  if (!Hls.isSupported()) throw new Error("This browser cannot play HLS.");

  const intent = trackIntent(audio);
  let hls: InstanceType<typeof Hls> | null = null;
  let lastReload = -Infinity;
  let next: ReturnType<typeof setTimeout> | undefined;

  // Destroying empties the element: the next play() starts again from a fresh playlist.
  // It goes first: emptying the element drops a pause event still queued.
  const stop = () => {
    hls?.destroy();
    hls = null;
    halt(audio);
  };

  const start = (at: number, resume: boolean) => {
    hls?.destroy();
    const instance = new Hls({ startPosition: at });
    let failed = false;
    hls = instance;
    instance.on(Hls.Events.ERROR, (_event, data) => {
      if (instance !== hls || failed) return;
      // A signed URL that answers 403 (expired) or 404 (version replaced) never recovers; hls.js
      // would retry it for half a minute before calling it fatal, so the first one is enough.
      const code = data.response?.code;
      const stale = data.type === Hls.ErrorTypes.NETWORK_ERROR && (code === 403 || code === 404);
      if (!stale && !data.fatal) return; // hls.js retries the rest itself
      failed = true;
      // Outside hls.js's own event dispatch, which should not see its instance destroyed.
      next = setTimeout(() => {
        if (stale && Date.now() - lastReload >= RELOAD_EVERY_MS) {
          lastReload = Date.now();
          start(audio.currentTime, intent.playing);
        } else {
          stop();
        }
      }, 0);
    });
    instance.loadSource(url);
    instance.attachMedia(audio);
    if (resume) {
      audio.play().catch((error) => {
        if (refused(error) && instance === hls) stop();
      });
    }
  };

  start(startAt, false);
  return () => {
    clearTimeout(next);
    intent.stop();
    hls?.destroy();
    hls = null;
  };
}
