"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { usePlayer } from "@/components/player/PlayerProvider";
import { listeningSeconds, rateOf } from "@/components/player/speed";
import { formatDuration } from "@/lib/cx/text";
import type { PublicTrack } from "@/lib/cx/types";
import { barHeights, litOffset, timeAtX } from "./meter-math";

const WIDE = "(min-width: 48rem)";
const STEP_S = 5;
/**
 * How much a bar right under the pointer grows, added to its height (1 = a full bar). Bars stop at 86% of the
 * meter (.cx-bar), so even a full one stays inside.
 */
const LIFT = 0.16;
/** The width of the bump under the pointer, in bars. */
const SPREAD = 2.6;

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const getWide = () => window.matchMedia(WIDE).matches;
const getServerWide = () => true;

/**
 * The track's waveform as a big level meter: 64 bars (32 on phones), dim, with a lit copy on top that a translation
 * reveals up to where the sound is. While this track plays, a requestAnimationFrame loop moves the lit layer and the
 * playhead from getTime(); nothing per frame goes through React. Under the pointer the bars rise on damped springs
 * (as the hero's letters do) and a label shows the time there; a click or a drag seeks, starting the track if needed.
 * queue: the list the track belongs to, so playing from here plays on through it.
 */
export default function Meter({ track, active, queue }: { track: PublicTrack; active: boolean; queue: PublicTrack[] }) {
  const { playing, duration: elementDuration, speed, play, seek, getTime } = usePlayer();
  const wide = useSyncExternalStore(subscribeWide, getWide, getServerWide);
  const count = wide ? 64 : 32;
  const heights = useMemo(() => barHeights(track.peaks, count), [track.peaks, count]);
  const rate = rateOf(speed);
  // The element knows the real length once this track is loaded; until then, the stored one.
  const duration = active && elementDuration > 0 ? elementDuration : (track.durationMs ?? 0) / 1000;

  const rootRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const litRef = useRef<HTMLDivElement>(null);
  const litInnerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  // What paint() and the pointer handlers read. scrub is the time under a pressed pointer, until it lets go.
  const live = useRef({ track, queue, active, duration, rate, heights, scrub: null as number | null, shown: "" });

  useEffect(() => {
    Object.assign(live.current, { track, queue, active, duration, rate, heights });
  });

  const paint = useCallback(() => {
    const v = live.current;
    const t = v.scrub ?? (v.active ? getTime() : 0);
    const p = v.duration > 0 ? clamp(t / v.duration, 0, 1) : 0;
    const offset = litOffset(p);
    if (litRef.current) litRef.current.style.transform = `translateX(${offset}%)`;
    if (litInnerRef.current) litInnerRef.current.style.transform = `translateX(${-offset}%)`;
    if (headRef.current) headRef.current.style.transform = `translateX(${p * 100}%)`;
    rootRef.current?.toggleAttribute("data-live", v.active || v.scrub !== null);

    const now = formatDuration(listeningSeconds(t, v.rate));
    const text = `${now} of ${formatDuration(listeningSeconds(v.duration, v.rate))}`;
    if (text === v.shown) return;
    v.shown = text;
    rootRef.current?.setAttribute("aria-valuenow", String(Math.floor(t)));
    rootRef.current?.setAttribute("aria-valuetext", text);
  }, [getTime]);

  // Every frame while this track plays; paused, a few times a second, for seeks made elsewhere (the player bar,
  // the lock screen). Otherwise once, for the new track, length or speed (live.current is already up to date: the
  // effect above runs first).
  useEffect(() => {
    live.current.shown = "";
    paint();
    if (!active) return;
    if (!playing) {
      const id = window.setInterval(paint, 250);
      return () => window.clearInterval(id);
    }
    let raf = 0;
    const loop = () => {
      paint();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [track, active, playing, duration, rate, paint]);

  // The pointer: hover springs, the time label, and scrubbing. Native listeners, as they share one state.
  useEffect(() => {
    const root = rootRef.current;
    const dim = dimRef.current;
    const lit = litInnerRef.current;
    if (!root || !dim || !lit) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lifts = [dim, lit].map((layer) => Array.from(layer.querySelectorAll<HTMLElement>(".cx-lift")));
    const n = count;
    const v = new Float32Array(n);
    const vel = new Float32Array(n);
    const shown = new Float32Array(n);
    const kicks: { i: number; at: number; amount: number }[] = [];
    let pointerX = 0;
    // The meter's width, taken from the pointer events' measurement so the frame loop never forces a layout.
    let width = root.clientWidth || 1;
    let inside = false;
    let running = false;
    let raf = 0;

    // The spring's value is added to the bar's height; the lift element scales the bar by the matching factor.
    const write = (i: number) => {
      const h = live.current.heights[i] ?? 1;
      const transform = `scaleY(${Math.max(0, 1 + v[i] / h).toFixed(4)})`;
      for (const layer of lifts) if (layer[i]) layer[i].style.transform = transform;
      shown[i] = v[i];
    };

    const step = (now: number) => {
      let busy = inside;
      for (let k = kicks.length - 1; k >= 0; k--) {
        if (kicks[k].at <= now) {
          vel[kicks[k].i] += kicks[k].amount;
          kicks.splice(k, 1);
        }
      }
      if (kicks.length) busy = true;

      const unit = width / n;
      for (let i = 0; i < n; i++) {
        let target = 0;
        if (inside) {
          const d = (pointerX - (i + 0.5) * unit) / (unit * SPREAD);
          target = LIFT * Math.exp(-d * d);
        }
        vel[i] += (target - v[i]) * 0.14;
        vel[i] *= 0.8;
        v[i] += vel[i];
        if (Math.abs(vel[i]) > 1e-4 || Math.abs(target - v[i]) > 1e-4) busy = true;
        if (Math.abs(v[i] - shown[i]) > 5e-4) write(i);
      }

      if (busy) raf = requestAnimationFrame(step);
      else running = false;
    };

    const wake = () => {
      if (still || running) return;
      running = true;
      raf = requestAnimationFrame(step);
    };

    // A tap is a drum hit: the bars jump in a ripple that starts where it landed.
    const hit = (x: number) => {
      const now = performance.now();
      const unit = width / n;
      for (let i = 0; i < n; i++) {
        kicks.push({ i, at: now + (Math.abs((i + 0.5) * unit - x) / width) * 260, amount: 0.05 });
      }
      wake();
    };

    const xOf = (e: PointerEvent) => {
      const box = root.getBoundingClientRect();
      width = box.width || 1;
      return clamp(e.clientX - box.left, 0, width);
    };
    const timeOf = (x: number) => timeAtX(x, width, live.current.duration);

    const showTip = (x: number) => {
      if (hoverRef.current) hoverRef.current.style.transform = `translateX(${x}px)`;
      if (tipRef.current) tipRef.current.textContent = formatDuration(listeningSeconds(timeOf(x), live.current.rate));
      root.dataset.hover = "";
    };
    const hideTip = () => delete root.dataset.hover;

    const onMove = (e: PointerEvent) => {
      const scrubbing = live.current.scrub !== null;
      // Touch has no hover: only a pressed finger lifts the bars.
      if (e.pointerType !== "mouse" && !scrubbing) return;
      pointerX = xOf(e);
      inside = true;
      showTip(pointerX);
      wake();
      if (scrubbing) {
        live.current.scrub = timeOf(pointerX);
        paint();
      }
    };

    const onLeave = (e: PointerEvent) => {
      if (live.current.scrub !== null && root.hasPointerCapture(e.pointerId)) return;
      inside = false;
      hideTip();
      wake();
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || live.current.duration <= 0) return;
      root.setPointerCapture(e.pointerId);
      root.dataset.scrubbing = "";
      pointerX = xOf(e);
      inside = true;
      live.current.scrub = timeOf(pointerX);
      showTip(pointerX);
      hit(pointerX);
      paint();
    };

    const release = (e: PointerEvent, commit: boolean) => {
      const t = live.current.scrub;
      if (t === null) return;
      live.current.scrub = null;
      delete root.dataset.scrubbing;
      if (e.pointerType !== "mouse") {
        inside = false;
        hideTip();
      }
      if (commit) {
        const { active: isActive, track: current, queue: list } = live.current;
        if (isActive) seek(t);
        else play(current, list, t);
      }
      paint();
      wake();
    };
    const onUp = (e: PointerEvent) => release(e, true);
    const onCancel = (e: PointerEvent) => release(e, false);

    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onCancel);
    return () => {
      cancelAnimationFrame(raf);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onCancel);
      for (const layer of lifts) for (const el of layer) el.style.transform = "";
    };
  }, [count, paint, play, seek]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const { active: isActive, duration: d } = live.current;
    const t = isActive ? getTime() : 0;
    const to =
      e.key === "ArrowLeft" || e.key === "ArrowDown"
        ? t - STEP_S
        : e.key === "ArrowRight" || e.key === "ArrowUp"
          ? t + STEP_S
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? d
              : null;
    if (to === null) return;
    e.preventDefault();
    const target = clamp(to, 0, d);
    if (isActive) seek(target);
    else play(track, queue, target);
    paint();
  };

  return (
    <div
      ref={rootRef}
      role="slider"
      tabIndex={0}
      aria-label={`Position in ${track.title}`}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={0}
      aria-valuetext={`0:00 of ${formatDuration(listeningSeconds(duration, rate))}`}
      onKeyDown={onKeyDown}
      className="cx-meter relative h-[clamp(7.5rem,34vw,10rem)] cursor-pointer touch-pan-y select-none md:h-[clamp(12rem,24vw,22rem)]"
    >
      <Bars layerRef={dimRef} heights={heights} className="text-paper/20" />
      <div ref={litRef} className="cx-lit absolute inset-0 overflow-hidden">
        <Bars layerRef={litInnerRef} heights={heights} className="cx-lit-inner text-signal-night" />
      </div>

      {/* The playhead, slid along by paint(). */}
      <div ref={headRef} aria-hidden className="cx-head pointer-events-none absolute inset-x-0 top-[calc(14%-0.75rem)] -bottom-2">
        <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 rounded-full bg-paper" />
      </div>

      {/* Under the pointer: a hairline, and the time there above the bars. */}
      <div ref={hoverRef} aria-hidden className="cx-hover pointer-events-none absolute inset-x-0 top-0 bottom-0">
        <span className="cx-hairline absolute inset-y-0 left-0 w-px -translate-x-1/2 bg-paper/45" />
        <span
          ref={tipRef}
          className="absolute -top-1 left-0 -translate-x-1/2 -translate-y-full rounded-sm bg-paper px-1.5 py-1 text-[0.75rem] leading-none font-medium text-night tabular-nums"
        />
      </div>
    </div>
  );
}

/**
 * One layer of bars. Each bar is three spans: the waveform's height (a scaleY that eases to the next track's shape),
 * the hover lift (written by the springs), and the coloured block that grows in on the first paint.
 */
function Bars({ layerRef, heights, className }: { layerRef: RefObject<HTMLDivElement | null>; heights: number[]; className: string }) {
  const last = Math.max(1, heights.length - 1);
  return (
    <div ref={layerRef} aria-hidden className={`absolute inset-0 flex items-end gap-[3px] md:gap-1.5 ${className}`}>
      {heights.map((h, i) => (
        <span key={i} className="cx-bar" style={{ transform: `scaleY(${h})`, "--d": i / last } as CSSProperties}>
          <span className="cx-lift">
            <span className="cx-bar-in" />
          </span>
        </span>
      ))}
    </div>
  );
}
