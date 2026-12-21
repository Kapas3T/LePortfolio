"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { downsample } from "@/lib/cx/peaks";
import { formatDuration } from "@/lib/cx/text";
import type { PublicTrack } from "@/lib/cx/types";
import { usePlayer } from "./PlayerProvider";
import SpeedSwitch from "./SpeedSwitch";
import { listeningSeconds, rateOf } from "./speed";

const BARS = 24;
const STEP_S = 5;
/** Playing, but the time has not moved for this long: it is loading. */
const WAITING_AFTER_MS = 450;
/** Room for the speeds' names (the second row on tablets, the single row from 1024 px); below, their rates. */
const NAMES = "(min-width: 40rem)";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const order = (i: number) => ({ "--i": i }) as CSSProperties;

const subscribeNames = (onChange: () => void) => {
  const query = window.matchMedia(NAMES);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const getNames = () => window.matchMedia(NAMES).matches;
const getServerNames = () => false;

/** The bar along the bottom of every page. Nothing until the first play, then it rises and stays. */
export default function PlayerBar() {
  const { track } = usePlayer();
  return track ? <Bar track={track} /> : null;
}

/*
  The night surface, like _CX. One row on large screens, two on phones and tablets.
  The time, the progress and the mini meter's lit bars are written straight to the DOM from a
  requestAnimationFrame loop while playing (transform and text only), never through React state.
*/
function Bar({ track }: { track: PublicTrack }) {
  const { queue, playing, duration, speed, toggle, seek, next, previous, getTime } = usePlayer();
  const names = useSyncExternalStore(subscribeNames, getNames, getServerNames);
  const rate = rateOf(speed);

  const barRef = useRef<HTMLDivElement>(null);
  const seekRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipTextRef = useRef<HTMLSpanElement>(null);
  const litRef = useRef<HTMLDivElement>(null);
  const litInnerRef = useRef<HTMLDivElement>(null);
  const phoneTimeRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  // What paint() reads. scrub is the time under a dragging pointer, until it lets go.
  const view = useRef({ duration, rate, scrub: null as number | null, shown: "" });

  const heights = useMemo(() => downsample(track.peaks, BARS).map((h) => Math.min(1, Math.max(0.12, h))), [track.peaks]);
  const at = queue.findIndex((t) => t.id === track.id);
  const hasNext = at >= 0 && at < queue.length - 1;
  const kind = track.kind === "released" ? "Released" : "Unreleased";

  const paint = useCallback(() => {
    const v = view.current;
    const t = v.scrub ?? getTime();
    const p = v.duration > 0 ? clamp01(t / v.duration) : 0;
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${p})`;
    if (thumbRef.current) thumbRef.current.style.transform = `translateX(${p * 100}%)`;
    if (litRef.current) litRef.current.style.transform = `translateX(${(p - 1) * 100}%)`;
    if (litInnerRef.current) litInnerRef.current.style.transform = `translateX(${(1 - p) * 100}%)`;

    const now = formatDuration(listeningSeconds(t, v.rate));
    const total = formatDuration(listeningSeconds(v.duration, v.rate));
    const text = `${now} / ${total}`;
    if (text === v.shown) return;
    v.shown = text;
    for (const el of [phoneTimeRef.current, timeRef.current]) if (el) el.textContent = text;
    seekRef.current?.setAttribute("aria-valuenow", String(Math.floor(t)));
    seekRef.current?.setAttribute("aria-valuetext", `${now} of ${total}`);
  }, [getTime]);

  useEffect(() => {
    const v = view.current;
    v.duration = duration;
    v.rate = rate;
    v.shown = "";
    paint();
  }, [duration, rate, paint]);

  // While playing, every frame; paused, a few times a second, for seeks made elsewhere
  // (the page's meter, the lock screen). Time that stands still while playing means loading.
  useEffect(() => {
    const bar = barRef.current;
    if (!playing) {
      paint();
      const id = window.setInterval(paint, 250);
      return () => window.clearInterval(id);
    }
    let raf = 0;
    let last = -1;
    let since = 0;
    const loop = (now: number) => {
      const t = getTime();
      if (t !== last) {
        last = t;
        since = now;
        bar?.removeAttribute("data-waiting");
      } else if (now - since > WAITING_AFTER_MS) {
        bar?.setAttribute("data-waiting", "");
      }
      paint();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      bar?.removeAttribute("data-waiting");
    };
  }, [playing, getTime, paint]);

  // The page keeps room for the bar at its bottom (body padding in globals.css).
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--player-h", `${bar.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--player-h");
    };
  }, []);

  const timeAt = (clientX: number) => {
    const el = seekRef.current;
    if (!el) return 0;
    const box = el.getBoundingClientRect();
    return clamp01((clientX - box.left) / box.width) * view.current.duration;
  };

  // The time under the pointer: a ghost of the progress up to it, and a label above it.
  const hover = (clientX: number) => {
    const { duration: d, rate: r } = view.current;
    if (d <= 0) return;
    const t = timeAt(clientX);
    if (ghostRef.current) ghostRef.current.style.transform = `scaleX(${t / d})`;
    if (tipRef.current) tipRef.current.style.transform = `translateX(${(t / d) * 100}%)`;
    if (tipTextRef.current) tipTextRef.current.textContent = formatDuration(listeningSeconds(t, r));
  };

  // Dragging previews the time; the seek happens on release, so HLS loads one place, not every one crossed.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || view.current.duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.dataset.scrubbing = "";
    view.current.scrub = timeAt(e.clientX);
    hover(e.clientX);
    paint();
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    hover(e.clientX);
    if (view.current.scrub === null) return;
    view.current.scrub = timeAt(e.clientX);
    paint();
  };
  const endScrub = (e: PointerEvent<HTMLDivElement>, commit: boolean) => {
    const t = view.current.scrub;
    if (t === null) return;
    view.current.scrub = null;
    delete e.currentTarget.dataset.scrubbing;
    if (commit) seek(t);
    paint();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = getTime();
    const to =
      e.key === "ArrowLeft" || e.key === "ArrowDown"
        ? t - STEP_S
        : e.key === "ArrowRight" || e.key === "ArrowUp"
          ? t + STEP_S
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? view.current.duration
              : null;
    if (to === null) return;
    e.preventDefault();
    seek(to);
    paint();
  };

  return (
    <div
      ref={barRef}
      role="region"
      aria-label="Player"
      data-surface="night"
      data-playing={playing || undefined}
      style={{ viewTransitionName: "player-bar" }}
      className="player-bar on-night fixed inset-x-0 bottom-0 z-40 overflow-x-clip border-t border-paper/10 bg-night pb-[env(safe-area-inset-bottom)] text-paper"
    >
      <div className="flex flex-col gap-1.5 px-page pt-3 pb-2 lg:h-[4.25rem] lg:flex-row lg:items-center lg:gap-4 lg:py-0 xl:gap-5">
        <div className="flex min-w-0 items-center gap-3 lg:contents">
          <MiniMeter heights={heights} litRef={litRef} litInnerRef={litInnerRef} />

          <div className="player-rise min-w-0 flex-1 leading-tight lg:w-36 lg:flex-none xl:w-44" style={order(1)}>
            <p key={track.id} title={track.title} className="player-swap truncate text-[0.9375rem] font-semibold wdth-100">
              {track.title}
            </p>
            {/* Phones show the time here; tablets the kind and the time; large screens the kind (the time sits under the slider). */}
            <p className="mt-0.5 truncate text-[0.8125rem] text-dim-night wdth-112">
              <span className="max-sm:hidden">{kind}</span>
              <span aria-hidden className="tabular-nums lg:hidden">
                <span className="max-sm:hidden">{" · "}</span>
                <span ref={phoneTimeRef} />
              </span>
            </p>
          </div>

          <div className="player-rise flex shrink-0 items-center gap-0.5 lg:gap-1.5" style={order(2)}>
            <button
              type="button"
              onClick={previous}
              aria-label="Previous"
              className="player-skip grid size-8 place-items-center rounded-full text-paper/75 transition-colors hover:text-paper sm:size-9"
              style={{ "--nudge": "-3px" } as CSSProperties}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]">
                <path d="M6 5h2v14H6zM19 5v14L9.5 12z" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
              data-playing={playing || undefined}
              className="player-play relative grid size-10 place-items-center rounded-full bg-paper text-night"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="player-icon player-icon-play col-start-1 row-start-1 size-[18px] translate-x-px">
                <path d="M7 5v14l12-7z" fill="currentColor" />
              </svg>
              <svg aria-hidden viewBox="0 0 24 24" className="player-icon player-icon-pause col-start-1 row-start-1 size-[18px]">
                <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
              </svg>
              <svg aria-hidden viewBox="0 0 48 48" className="player-ring pointer-events-none absolute -inset-1 text-signal-night">
                <circle cx="24" cy="24" r="22.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="34 108" />
              </svg>
            </button>
            <button
              type="button"
              onClick={next}
              disabled={!hasNext}
              aria-label="Next"
              className="player-skip grid size-8 place-items-center rounded-full text-paper/75 transition-colors hover:text-paper disabled:pointer-events-none disabled:opacity-30 sm:size-9"
              style={{ "--nudge": "3px" } as CSSProperties}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]">
                <path d="M16 5h2v14h-2zM5 5v14l9.5-7z" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-3 sm:gap-4 lg:contents">
          {/* From 1024 px the time sits under the end of the line, which leaves the row room for the speeds' names. */}
          <div className="player-rise flex min-w-0 flex-1 flex-col" style={order(3)}>
            {/* aria-valuenow and aria-valuetext follow playback from paint(). */}
            <div
              ref={seekRef}
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={0}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => endScrub(e, true)}
              onPointerCancel={(e) => endScrub(e, false)}
              onKeyDown={onKeyDown}
              className="player-seek relative h-7 min-w-0 cursor-pointer touch-none select-none lg:h-6"
            >
              <div className="seek-track absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-paper/15">
                <div ref={ghostRef} className="seek-ghost absolute inset-0 bg-paper/25" />
                <div ref={fillRef} className="seek-fill absolute inset-0 bg-signal-night" />
              </div>
              <div ref={thumbRef} className="pointer-events-none absolute inset-x-0 top-1/2">
                <span className="seek-dot absolute top-0 left-0 size-3 rounded-full bg-paper" />
              </div>
              <div ref={tipRef} aria-hidden className="seek-tip pointer-events-none absolute inset-x-0 bottom-full">
                <span
                  ref={tipTextRef}
                  className="absolute bottom-0.5 left-0 -translate-x-1/2 rounded-sm bg-paper px-1.5 py-1 text-[0.75rem] leading-none font-medium text-night tabular-nums"
                />
              </div>
            </div>

            <span
              ref={timeRef}
              aria-hidden
              className="-mt-1 hidden self-end text-[0.75rem] leading-none text-dim-night tabular-nums wdth-100 lg:block"
            />
          </div>

          <div className="player-rise shrink-0" style={order(4)}>
            <SpeedSwitch compact={!names} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The track's waveform as 24 bars, lit up to where it is playing. The lit copy sits in a
 * window that a translation slides open; while the sound plays, the bars bounce like a meter.
 */
function MiniMeter({
  heights,
  litRef,
  litInnerRef,
}: {
  heights: number[];
  litRef: RefObject<HTMLDivElement | null>;
  litInnerRef: RefObject<HTMLDivElement | null>;
}) {
  const bars = heights.map((h, i) => (
    <span key={i} className="mini-bar" style={{ transform: `scaleY(${h})` }}>
      <span style={{ "--i": i, "--k": (i * 7) % 5 } as CSSProperties} />
    </span>
  ));
  return (
    <div aria-hidden className="mini-meter player-rise relative h-7 w-[47px] shrink-0 overflow-hidden sm:w-[71px]" style={order(0)}>
      <div className="absolute inset-0 flex items-end gap-px text-paper/25">{bars}</div>
      <div ref={litRef} className="mini-lit absolute inset-0 overflow-hidden">
        <div ref={litInnerRef} className="absolute inset-0 flex items-end gap-px text-signal-night">
          {bars}
        </div>
      </div>
    </div>
  );
}
