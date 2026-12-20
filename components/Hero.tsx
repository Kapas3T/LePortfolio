"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";

/*
  The hero is the name, as large as the screen allows.
  It rises and opens along Archivo's width axis on load (pure CSS, from first paint),
  acts like a level meter under the pointer, bounces when tapped, and on scroll
  shrinks into the logo slot of the nav. Only transform and opacity move,
  so the browser keeps it on the compositor and it stays smooth.
*/

const WORD = "kapas";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);

export default function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const letterRefs = useRef<HTMLSpanElement[]>([]);
  // Where the name has to go to sit exactly on the nav logo.
  const dock = useRef({ dx: 0, dy: 0, s: 1 });
  const reduce = useReducedMotion() ?? false;

  const { scrollYProgress: p } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  // The flight takes the first 60% of the pinned scroll; the statement below slides in over the rest.
  const travel = (v: number) => (reduce ? 0 : easeInOut(clamp01(v / 0.6)));
  const x = useTransform(p, (v) => dock.current.dx * travel(v));
  const y = useTransform(p, (v) => dock.current.dy * travel(v));
  // Geometric, so the shrink feels even instead of collapsing at the start.
  const scale = useTransform(p, (v) => dock.current.s ** travel(v));
  const wordOpacity = useTransform(p, (v) => (reduce ? 1 : 1 - clamp01((v - 0.56) / 0.05)));
  const fade = useTransform(p, [0, 0.25], [1, 0]);

  const measure = () => {
    const row = rowRef.current;
    const logo = document.querySelector<HTMLElement>("[data-nav-logo]");
    if (!row || !logo) return;
    // Offsets ignore transforms (the nav fades in with one), the header is fixed at the
    // top left, and the stage is pinned to the top of the viewport.
    const target = { left: logo.offsetLeft, top: logo.offsetTop, width: logo.offsetWidth, height: logo.offsetHeight };
    const s = target.width / row.offsetWidth;
    const glyphCenter = row.offsetTop + row.offsetHeight * 0.4 * s;
    dock.current = {
      s,
      dx: target.left - row.offsetLeft,
      dy: target.top + target.height / 2 - glyphCenter,
    };
  };

  // Hand the name to the nav once it has arrived there.
  useMotionValueEvent(p, "change", (v) => {
    if (v < 0.02) measure();
    if (!reduce) document.documentElement.dataset.hero = v >= 0.6 ? "docked" : "open";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (!reduce) root.dataset.hero = p.get() >= 0.6 ? "docked" : "open";
    measure();
    const stage = stageRef.current;
    const resize = new ResizeObserver(measure);
    if (stage) resize.observe(stage);
    return () => {
      resize.disconnect();
      delete root.dataset.hero;
    };
  }, [p, reduce]);

  // The level meter: one damped spring per letter, written straight to the DOM.
  useEffect(() => {
    const stage = stageRef.current;
    const row = rowRef.current;
    const els = letterRefs.current;
    if (reduce || !stage || !row || els.length === 0) return;

    const n = els.length;
    const v = new Float32Array(n);
    const vel = new Float32Array(n);
    const shown = new Float32Array(n);
    const hot = new Array<boolean>(n).fill(false);
    const kicks: { i: number; at: number; amount: number }[] = [];
    let centers: number[] = [];
    let pointerX = 0;
    let closeness = 0;
    let inside = false;
    let running = false;
    let raf = 0;

    const readCenters = () => {
      centers = els.map((el) => row.offsetLeft + el.offsetLeft + el.offsetWidth / 2);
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

      const unit = row.offsetWidth / n;
      for (let i = 0; i < n; i++) {
        let target = 0;
        if (inside) {
          const d = (pointerX - centers[i]) / (unit * 0.85);
          target = 0.4 * closeness * Math.exp(-d * d);
        }
        vel[i] += (target - v[i]) * 0.14;
        vel[i] *= 0.8;
        v[i] += vel[i];
        if (Math.abs(vel[i]) > 1e-4 || Math.abs(target - v[i]) > 1e-4) busy = true;
        if (Math.abs(v[i] - shown[i]) > 5e-4) {
          els[i].style.transform = `scaleY(${(1 + v[i]).toFixed(4)})`;
          shown[i] = v[i];
        }
        const isHot = target > 0.18;
        if (isHot !== hot[i]) {
          els[i].classList.toggle("is-hot", isHot);
          hot[i] = isHot;
        }
      }

      if (busy) raf = requestAnimationFrame(step);
      else running = false;
    };

    const wake = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(step);
    };

    const pinned = () => p.get() < 0.02;

    const onMove = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      const nowInside = pinned() && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (nowInside) {
        if (!inside) readCenters();
        pointerX = e.clientX - r.left;
        const rowMid = row.offsetTop + row.offsetHeight * 0.4;
        closeness = 0.35 + 0.65 * (1 - clamp01(Math.abs(e.clientY - r.top - rowMid) / (r.height * 0.6)));
      }
      if (nowInside || inside) {
        inside = nowInside;
        wake();
      }
    };

    const onLeave = () => {
      inside = false;
      wake();
    };

    // A drum hit: the letters jump in a ripple that starts where you tapped.
    const hit = (originX: number, strength: number) => {
      readCenters();
      const now = performance.now();
      const width = row.offsetWidth || 1;
      for (let i = 0; i < n; i++) {
        kicks.push({ i, at: now + (Math.abs(centers[i] - originX) / width) * 280, amount: 0.075 * strength });
      }
      wake();
    };

    const onDown = (e: PointerEvent) => {
      if (!pinned()) return;
      hit(e.clientX - stage.getBoundingClientRect().left, 1);
    };

    stage.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    // One bounce after the intro lands, as a hint that the name responds.
    const hint = window.setTimeout(() => hit(0, 0.8), Math.max(400, 2200 - performance.now()));

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(hint);
      stage.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [p, reduce]);

  return (
    <section ref={sectionRef} id="top" className="relative h-[170vh]">
      <div
        ref={stageRef}
        className="@container sticky top-0 flex h-svh flex-col justify-end gap-12 overflow-hidden px-page pt-28 pb-[9vh] md:justify-between md:gap-0 md:pt-36 md:pb-[7vh]"
      >
        <motion.div style={{ opacity: fade }}>
          <p className="intro-fade max-w-[22ch] text-[clamp(1.25rem,2.1vw,1.875rem)] leading-[1.18] font-medium tracking-[-0.01em] wdth-112 [--intro-delay:1.2s]">
            Developer, music producer and graphic designer.
          </p>
        </motion.div>

        <div>
          <h1 className="sr-only">kapas</h1>
          <motion.div
            ref={rowRef}
            aria-hidden
            className="hero-word relative flex w-fit"
            style={{ x, y, scale, opacity: wordOpacity, originX: 0, originY: 0 }}
          >
            {[...WORD].map((ch, i) => (
              <span
                key={i}
                ref={(el) => {
                  if (el) letterRefs.current[i] = el;
                }}
                className="hero-clip"
              >
                <span className="hero-rise" style={{ "--i": i } as CSSProperties}>
                  {ch}
                </span>
              </span>
            ))}
          </motion.div>
          <motion.div style={{ opacity: fade }}>
            <div aria-hidden className="hero-line h-[2px] bg-signal" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
