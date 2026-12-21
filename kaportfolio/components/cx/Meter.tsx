"use client";

import { useCallback, useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { usePlayer } from "@/components/player/PlayerProvider";
import { listeningSeconds, rateOf } from "@/components/player/speed";
import { formatDuration } from "@/lib/cx/text";
import type { PublicTrack } from "@/lib/cx/types";
import { barHeights, litOffset, timeAtX } from "./meter-math";

/** 64 bars from here, 32 below (globals.css hides every other bar and picks its 32-bar height). */
const WIDE = "(min-width: 48rem)";
const REDUCE = "(prefers-reduced-motion: reduce)";
const STEP_S = 5;
/**
 * How much a bar right under the pointer grows, added to its height (1 = a full bar). Bars stop at 86% of the
 * meter (.cx-bar), so even a full one stays inside.
 */
const LIFT = 0.16;
/** The width of the bump under the pointer, in bars. */
const SPREAD = 2.6;
/** About half the time label's width: near the meter's ends it stops there instead of being cut by the edge. */
const TIP_HALF = 24;

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

/**
 * The track's waveform as a big level meter: 64 bars (32 on phones), dim, with a lit copy on top that a translation
 * reveals up to where the sound is. While this track plays, a requestAnimationFrame loop moves the lit layer and the
 * playhead from getTime(); nothing per frame goes through React. Under the pointer the bars rise on damped springs
 * (as the hero's letters do) and a label shows the time there; a click or a drag seeks, starting the track if needed.
 * queue: the list the track belongs to, so playing from here plays on through it.
 */
export default function Meter({ track, active, queue }: { track: PublicTrack; active: boolean; queue: PublicTrack[] }) {
  const { playing, duration: elementDuration, speed, play, seek, getTime } = usePlayer();
  // Both shapes are in the HTML, so the server renders the right meter for any width and hydration changes nothing.
  const wide = useMemo(() => barHeights(track.peaks, 64), [track.peaks]);
  const narrow = useMemo(() => barHeights(track.peaks, 32), [track.peaks]);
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
  const live = useRef({ track, queue, active, duration, rate, wide, narrow, scrub: null as number | null, shown: "" });

  useEffect(() => {
    Object.assign(live.current, { track, queue, active, duration, rate, wide, narrow });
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
    const wideQuery = window.matchMedia(WIDE);
    const reduceQuery = window.matchMedia(REDUCE);
    const lifts = [dim, lit].map((layer) => Array.from(layer.querySelectorAll<HTMLElement>(".cx-lift")));
    // The springs work on the visible bars: all 64, or every other one below 48rem.
    let n = wideQuery.matches ? 64 : 32;
    let still = reduceQuery.matches;
    const v = new Float32Array(64);
    const vel = new Float32Array(64);
    const shown = new Float32Array(64);
    const kicks: { i: number; at: number; amount: number }[] = [];
    let pointerX = 0;
    // The meter's width, taken from the pointer events' measurement so the frame loop never forces a layout.
    let width = root.clientWidth || 1;
    let inside = false;
    let running = false;
    let raf = 0;

    // The spring's value is added to the bar's height; the lift element scales the bar by the matching factor.
    const write = (i: number) => {
      const h = (n === 64 ? live.current.wide[i] : live.current.narrow[i]) ?? 1;
      const at = n === 64 ? i : i * 2;
      const transform = `scaleY(${Math.max(0, 1 + v[i] / h).toFixed(4)})`;
      for (const layer of lifts) if (layer[at]) layer[at].style.transform = transform;
      shown[i] = v[i];
    };

    // Everything back at rest, for a change of bar count or of the motion preference.
    const settle = () => {
      cancelAnimationFrame(raf);
      running = false;
      kicks.length = 0;
      v.fill(0);
      vel.fill(0);
      shown.fill(0);
      for (const layer of lifts) for (const el of layer) el.style.transform = "";
    };
    const onWide = () => {
      settle();
      n = wideQuery.matches ? 64 : 32;
    };
    const onReduce = () => {
      still = reduceQuery.matches;
      // Motion back on with the pointer already resting on the meter: lift under it without waiting for a move.
      if (still) settle();
      else wake();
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
      if (still) return;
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
      const tip = tipRef.current;
      if (tip) {
        tip.textContent = formatDuration(listeningSeconds(timeOf(x), live.current.rate));
        tip.style.transform = `translateX(${clamp(x, TIP_HALF, width - TIP_HALF) - x}px)`;
      }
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
    wideQuery.addEventListener("change", onWide);
    reduceQuery.addEventListener("change", onReduce);
    return () => {
      settle();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onCancel);
      wideQuery.removeEventListener("change", onWide);
      reduceQuery.removeEventListener("change", onReduce);
    };
  }, [paint, play, seek]);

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
      // overflow-x: clip keeps the playhead and the hover wrappers, slid across by their own width, from widening the
      // page (and repainting it every frame); the time label above the bars still shows (y stays visible).
      className="cx-meter relative h-[clamp(7.5rem,34vw,10rem)] cursor-pointer touch-pan-y overflow-x-clip select-none md:h-[clamp(12rem,24vw,22rem)]"
    >
      <Bars layerRef={dimRef} wide={wide} narrow={narrow} className="text-paper/20" />
      <div ref={litRef} className="cx-lit absolute inset-0 overflow-hidden">
        <Bars layerRef={litInnerRef} wide={wide} narrow={narrow} className="cx-lit-inner text-signal-night" />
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
 * One layer of 64 bars. Each bar is three spans: the waveform's height (a scaleY from --h, or --h2 below 48rem where
 * only every other bar shows, that eases to the next track's shape), the hover lift (written by the springs), and the
 * coloured block that grows in on the first paint.
 */
function Bars({ layerRef, wide, narrow, className }: { layerRef: RefObject<HTMLDivElement | null>; wide: number[]; narrow: number[]; className: string }) {
  return (
    <div ref={layerRef} aria-hidden className={`absolute inset-0 flex items-end gap-[3px] md:gap-1.5 ${className}`}>
      {wide.map((h, i) => (
        <span key={i} className="cx-bar" style={{ "--h": h, "--h2": narrow[i >> 1], "--d": i / 63 } as CSSProperties}>
          <span className="cx-lift">
            <span className="cx-bar-in" />
          </span>
        </span>
      ))}
    </div>
  );
}
