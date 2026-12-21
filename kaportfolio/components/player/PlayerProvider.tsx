"use client";

import {
  createContext,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PublicTrack } from "@/lib/cx/types";
import { setMediaHandlers, setMediaMetadata } from "./mediaSession";
import { countsAsPlay } from "./playCount";
import { seekTarget } from "./seek";
import { attachSource, refused } from "./source";
import { SPEED_KEY, applyRate, loadSpeed, rateOf, type SpeedId } from "./speed";

export type PlayerApi = {
  track: PublicTrack | null;
  queue: PublicTrack[];
  playing: boolean;
  duration: number;
  speed: SpeedId;
  play(track: PublicTrack, queue?: PublicTrack[], startAt?: number): void;
  toggle(): void;
  seek(seconds: number): void;
  next(): void;
  previous(): void;
  setSpeed(id: SpeedId): void;
  /** Reads the audio element: call it from a requestAnimationFrame loop, never keep it in state. */
  getTime(): number;
};

const PlayerContext = createContext<PlayerApi | null>(null);

export function usePlayer(): PlayerApi {
  const player = use(PlayerContext);
  if (!player) throw new Error("usePlayer() needs a <PlayerProvider> above it.");
  return player;
}

// The speed is kept in localStorage and applies to every sound. The server render, and so
// hydration, says Normal; the saved choice follows right after.
let savedSpeed: SpeedId | null = null;
const speedListeners = new Set<() => void>();
const subscribeSpeed = (listener: () => void) => {
  speedListeners.add(listener);
  return () => {
    speedListeners.delete(listener);
  };
};
const getSpeed = (): SpeedId => {
  if (savedSpeed === null) {
    try {
      savedSpeed = loadSpeed(window.localStorage);
    } catch {
      savedSpeed = "normal"; // storage blocked
    }
  }
  return savedSpeed;
};
const getServerSpeed = (): SpeedId => "normal";
const saveSpeed = (id: SpeedId) => {
  savedSpeed = id;
  try {
    window.localStorage.setItem(SPEED_KEY, id);
  } catch {
    // Storage blocked: the choice lasts as long as the tab.
  }
  speedListeners.forEach((listener) => listener());
};

// A play counts once per track and per tab: sessionStorage keeps the ids across a reload of the tab.
const PLAYED_KEY = "cx-played";
const playedHere = new Set<string>();
function firstPlayInTab(id: string): boolean {
  let stored = "";
  try {
    stored = sessionStorage.getItem(PLAYED_KEY) ?? "";
  } catch {
    // Storage blocked: the in-memory set still holds for this page.
  }
  if (playedHere.has(id) || stored.split(" ").includes(id)) return false;
  playedHere.add(id);
  try {
    sessionStorage.setItem(PLAYED_KEY, `${stored} ${id}`.trim());
  } catch {}
  return true;
}

/** previous() restarts the track past this point, and goes back one track before it. */
const RESTART_AFTER_S = 3;

const durationOf = (track: PublicTrack) => (track.durationMs ?? 0) / 1000;

/** With focus in one of these, Space belongs to the control. */
const OWNS_SPACE = "input, textarea, select, button, a[href], [contenteditable]:not([contenteditable='false'])";

/**
 * The site's one <audio> element and everything that drives it. It sits in the root layout,
 * so the sound keeps playing from page to page.
 */
export default function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [track, setTrack] = useState<PublicTrack | null>(null);
  const [queue, setQueue] = useState<PublicTrack[]>([]);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const speed = useSyncExternalStore(subscribeSpeed, getSpeed, getServerSpeed);

  // What the actions and the element's events read and write, without waiting for a render.
  const live = useRef({
    track: null as PublicTrack | null,
    queue: [] as PublicTrack[],
    /** Detaches the current source. */
    detach: null as (() => void) | null,
    /** Bumped by every load: a slower load that lost the race backs out. */
    loads: 0,
    /** A load has not finished attaching yet; the next one waits for it. */
    loading: false,
    chain: Promise.resolve(),
    /** The listener's intent; `playing` mirrors it. */
    wantPlay: false,
    /** The last known time, for while the element has no media (between sources). */
    position: 0,
    lastTick: 0,
    listened: 0,
    counted: false,
  });

  const actions = useMemo(() => {
    const st = live.current;

    const resume = (el: HTMLAudioElement) => {
      el.play().catch((error) => {
        // An interrupted play() means a newer load or a pause took over; anything else
        // (the autoplay policy, an unplayable source) leaves the player paused.
        if (!refused(error)) return;
        st.wantPlay = false;
        setPlaying(false);
      });
    };

    const alive = (el: HTMLAudioElement) =>
      st.detach !== null &&
      !el.error &&
      el.networkState !== HTMLMediaElement.NETWORK_EMPTY &&
      el.networkState !== HTMLMediaElement.NETWORK_NO_SOURCE;

    const load = (next: PublicTrack, startAt: number) => {
      const id = ++st.loads;
      st.track = next;
      st.position = startAt;
      st.lastTick = startAt;
      st.listened = 0;
      st.counted = false;
      setTrack(next);
      setDuration(durationOf(next));

      const run = async () => {
        const el = audioRef.current;
        if (!el || id !== st.loads) return;
        st.detach?.();
        st.detach = null;
        try {
          applyRate(el, rateOf(getSpeed()));
          // From st.position: a seek made while this load waited its turn wins over startAt.
          const attaching = attachSource(el, next, st.position);
          // Native HLS and hq set the source synchronously: playing right now keeps the
          // permission of the tap, which Safari asks for. hls.js loads first; Chrome and
          // Firefox allow a play() a moment after a tap.
          const early = el.hasAttribute("src");
          if (early && st.wantPlay) resume(el);
          st.detach = await attaching;
          if (id !== st.loads) return; // superseded: the next load detaches this one
          applyRate(el, rateOf(getSpeed()));
          if (!early && st.wantPlay) resume(el);
        } catch {
          if (id !== st.loads) return;
          st.wantPlay = false;
          setPlaying(false);
        } finally {
          if (id === st.loads) st.loading = false;
        }
      };

      // Two sources never attach at once: a load waits for the one still attaching.
      const busy = st.loading;
      st.loading = true;
      st.chain = busy ? st.chain.then(run, run) : run();
    };

    const getTime = () => {
      const el = audioRef.current;
      return el && el.readyState >= HTMLMediaElement.HAVE_METADATA ? el.currentTime : st.position;
    };

    // The track's length: the element's once known, else the one stored with the track.
    const trackSeconds = (el: HTMLAudioElement, track: PublicTrack) =>
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationOf(track);

    const seek = (seconds: number) => {
      const el = audioRef.current;
      if (!el || !st.track) return;
      const t = seekTarget(seconds, trackSeconds(el, st.track));
      if (t === null) return;
      st.position = t;
      st.lastTick = t;
      el.currentTime = t;
    };

    const play = (next: PublicTrack, list?: PublicTrack[], startAt?: number) => {
      const el = audioRef.current;
      if (!el) return;
      const same = st.track?.id === next.id;
      if (list) {
        st.queue = list;
        setQueue(list);
      } else if (!same) {
        st.queue = [next];
        setQueue([next]);
      }
      st.wantPlay = true;
      setPlaying(true);
      if (same && (st.loading || alive(el))) {
        if (startAt != null) seek(startAt);
        if (!st.loading) resume(el);
        return;
      }
      // A new track, or this one again after its source failed (back where it stopped).
      const from = startAt == null ? null : seekTarget(startAt, durationOf(next));
      load(next, from ?? (same ? st.position : 0));
    };

    const pause = () => {
      st.wantPlay = false;
      setPlaying(false);
      audioRef.current?.pause();
    };

    const toggle = () => {
      if (!st.track) return;
      if (st.wantPlay) pause();
      else play(st.track);
    };

    const index = () => st.queue.findIndex((t) => t.id === st.track?.id);

    const next = () => {
      const i = index();
      if (i >= 0 && i < st.queue.length - 1) play(st.queue[i + 1], st.queue);
    };

    const previous = () => {
      if (!st.track) return;
      const i = index();
      if (getTime() > RESTART_AFTER_S || i <= 0) seek(0);
      else play(st.queue[i - 1], st.queue);
    };

    const setSpeed = (id: SpeedId) => {
      saveSpeed(id);
      const el = audioRef.current;
      if (el) applyRate(el, rateOf(id));
    };

    /** Posts the play once it counts: after 30 s of listening, or at the end of a short track. */
    const countPlay = (ended: boolean) => {
      const el = audioRef.current;
      if (!el || !st.track) return;
      const counts = countsAsPlay({
        listened: st.listened,
        counted: st.counted,
        ended,
        trackSeconds: trackSeconds(el, st.track),
        rate: el.playbackRate || 1,
      });
      if (!counts) return;
      st.counted = true;
      if (!firstPlayInTab(st.track.id)) return;
      fetch(`/api/cx/${st.track.id}/play`, { method: "POST", keepalive: true }).catch(() => {});
    };

    return { play, pause, toggle, seek, next, previous, setSpeed, getTime, countPlay };
  }, []);

  // The element's own events: other sources of play and pause (media keys, the OS),
  // the real duration, listening time, and the end of a track.
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const st = live.current;

    const onPlay = () => {
      st.wantPlay = true;
      setPlaying(true);
    };
    const onPause = () => {
      // The end of a track pauses too: onEnded decides what comes next.
      if (el.ended) return;
      st.wantPlay = false;
      setPlaying(false);
    };
    const onDuration = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const onTime = () => {
      if (el.readyState < HTMLMediaElement.HAVE_METADATA) return;
      const t = el.currentTime;
      const step = t - st.lastTick;
      st.position = t;
      st.lastTick = t;
      // Track time played, at the current rate, is time listened; jumps are seeks.
      if (!el.paused && step > 0 && step <= 2) {
        st.listened += step / (el.playbackRate || 1);
        actions.countPlay(false);
      }
    };
    const onSeeked = () => {
      st.lastTick = el.currentTime;
    };
    const onEnded = () => {
      actions.countPlay(true);
      const i = st.queue.findIndex((t) => t.id === st.track?.id);
      if (i >= 0 && i < st.queue.length - 1) {
        actions.play(st.queue[i + 1], st.queue);
      } else {
        st.wantPlay = false;
        setPlaying(false);
      }
    };

    const events: [string, () => void][] = [
      ["play", onPlay],
      ["pause", onPause],
      ["durationchange", onDuration],
      ["timeupdate", onTime],
      ["seeked", onSeeked],
      ["ended", onEnded],
    ];
    for (const [name, handler] of events) el.addEventListener(name, handler);
    return () => {
      for (const [name, handler] of events) el.removeEventListener(name, handler);
    };
  }, [actions]);

  // Space plays and pauses, unless the focused control uses it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== " " || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!live.current.track) return;
      const target = e.target;
      if (target instanceof Element && target.closest(OWNS_SPACE)) return;
      if (target instanceof HTMLElement && target.isContentEditable) return;
      e.preventDefault();
      if (!e.repeat) actions.toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions]);

  // The lock screen and media keys. Metadata only changes with the track (its artwork is fetched each time).
  useEffect(() => {
    if (track) setMediaMetadata(track);
  }, [track]);

  const i = track ? queue.findIndex((t) => t.id === track.id) : -1;
  const hasNext = i >= 0 && i < queue.length - 1;
  useEffect(() => {
    if (!track) return;
    setMediaHandlers({
      play: () => actions.play(track),
      pause: actions.pause,
      seekTo: actions.seek,
      previous: actions.previous,
      next: hasNext ? actions.next : null,
    });
    return () => setMediaHandlers(null);
  }, [track, hasNext, actions]);

  const api = useMemo<PlayerApi>(
    () => ({
      track,
      queue,
      playing,
      duration,
      speed,
      play: actions.play,
      toggle: actions.toggle,
      seek: actions.seek,
      next: actions.next,
      previous: actions.previous,
      setSpeed: actions.setSpeed,
      getTime: actions.getTime,
    }),
    [track, queue, playing, duration, speed, actions],
  );

  return (
    <PlayerContext value={api}>
      {children}
      <audio ref={audioRef} />
    </PlayerContext>
  );
}
