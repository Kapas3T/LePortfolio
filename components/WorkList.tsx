"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { motion, useMotionValue, useSpring, useTransform, useVelocity } from "motion/react";
import { drawThumb, type Thumb } from "@/lib/thumbs";

type Project = {
  title: string;
  kind: string;
  year: string;
  // Colors are token names from globals.css, resolved when the preview draws.
  thumb: Thumb;
};

// Placeholder projects: swap in the real ones.
const WORK: Project[] = [
  { title: "Auto-upload bot", kind: "Code", year: "2026", thumb: { mode: "dots", bg: "--signal", fg: "--paper", speed: 1 } },
  { title: "Unreleased, vol. 1", kind: "Music", year: "2026", thumb: { mode: "bars", bg: "--alu", fg: "--ink", speed: 1.4 } },
  { title: "Cover art series", kind: "Graphic design", year: "2025", thumb: { mode: "rings", bg: "--paper", fg: "--signal", speed: 0.8 } },
  { title: "Link hub", kind: "Code and design", year: "2026", thumb: { mode: "ridge", bg: "--alu", fg: "--signal", speed: 0.7 } },
  { title: "This website", kind: "Code and design", year: "2026", thumb: { mode: "ridge", bg: "--signal", fg: "--paper", speed: 1 } },
];

export default function WorkList() {
  const [active, setActive] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // The preview trails the pointer on a spring and leans into fast moves.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 28, mass: 0.6 });
  const sy = useSpring(y, { stiffness: 260, damping: 28, mass: 0.6 });
  const rotate = useTransform(useVelocity(sx), [-1800, 1800], [-9, 9], { clamp: true });

  useEffect(() => {
    if (active === null) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const css = getComputedStyle(document.documentElement);
    const { thumb } = WORK[active];
    const style: Thumb = {
      ...thumb,
      bg: css.getPropertyValue(thumb.bg).trim(),
      fg: css.getPropertyValue(thumb.fg).trim(),
    };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const t0 = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      drawThumb(ctx, w, h, reduce ? 0 : (now - t0) / 1000, style);
      if (!reduce) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  // Sit just right of the pointer so the title under it stays readable; never leave the screen.
  const PREVIEW_W = 352;
  const previewX = (clientX: number) => Math.min(clientX + 40, window.innerWidth - PREVIEW_W - 24);

  const follow = (e: PointerEvent) => {
    x.set(previewX(e.clientX));
    y.set(e.clientY);
  };

  const enter = (i: number) => (e: PointerEvent) => {
    // First entry: appear under the pointer instead of flying in from the corner.
    if (active === null) {
      sx.jump(previewX(e.clientX));
      sy.jump(e.clientY);
    }
    follow(e);
    setActive(i);
  };

  return (
    <section id="work" data-surface="night" className="on-night bg-night px-page pt-32 pb-28 text-paper md:pt-44 md:pb-36">
      <h2 className="mb-10 text-[clamp(1.5rem,2.4vw,2.25rem)] font-semibold wdth-112 md:mb-14">Selected work</h2>

      <ul
        className="work-list border-b border-paper/15"
        onPointerMove={follow}
        onPointerLeave={() => setActive(null)}
      >
        {WORK.map((project, i) => (
          <li key={project.title}>
            <a
              href="#"
              onPointerEnter={enter(i)}
              className="work-row grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-paper/15 py-5 md:grid-cols-[minmax(0,1fr)_13rem_4rem] md:py-7"
            >
              <span className="work-name text-[clamp(1.75rem,4.2vw,4rem)] leading-[0.95] font-semibold tracking-[-0.01em]">
                {project.title}
              </span>
              <span className="hidden text-dim-night md:block">{project.kind}</span>
              <span className="text-right text-dim-night tabular-nums">{project.year}</span>
            </a>
          </li>
        ))}
      </ul>

      <motion.div
        aria-hidden
        className="fine-pointer-only pointer-events-none fixed top-0 left-0 z-40"
        style={{ x: sx, y: sy, rotate }}
      >
        <motion.div
          className="-mt-[7.5rem] h-[15rem] w-[22rem] origin-left overflow-hidden rounded-md"
          initial={false}
          animate={active === null ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
        >
          <canvas ref={canvasRef} className="size-full" />
        </motion.div>
      </motion.div>
    </section>
  );
}
