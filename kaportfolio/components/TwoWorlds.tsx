"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import {
  motion,
  useMotionTemplate,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";

/*
  Two names, one page. The code side (Kapas3T) sits in daylight; as you scroll,
  the sound side (_CX) rises over it as night, and the border between them is a live waveform.
  Each name stretches along Archivo's width axis while it is on stage.
*/

/** studyYear: "First", "Second"… as in "First-year developer". */
export default function TwoWorlds({ studyYear }: { studyYear: string }) {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const nightRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const traceRef = useRef<SVGPathElement>(null);

  const { scrollYProgress: p } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });

  // Where night begins, as a fraction of the screen from the top: 1 = not yet risen, 0 = full night.
  const edge = useTransform(p, [0.34, 0.62], [1, 0]);
  const codeWidth = useTransform(p, [0, 0.3], [62, 125]);
  const soundWidth = useTransform(p, [0.6, 0.92], [62, 125]);
  const codeShift = useTransform(p, [0.34, 0.62], [0, -90]);
  const soundShift = useTransform(p, [0.34, 0.66], [140, 0]);
  const codeCopy = useTransform(p, [0.08, 0.22], [0, 1]);
  const soundCopy = useTransform(p, [0.64, 0.78], [0, 1]);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const night = nightRef.current;
    const svg = svgRef.current;
    const trace = traceRef.current;
    if (!section || !stage || !night || !svg || !trace) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const POINTS = 120;
    const t0 = performance.now();
    let raf = 0;
    let inView = false;

    const render = (now: number) => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const e = edge.get();
      if (e >= 1) {
        night.style.clipPath = "inset(100% 0 0 0)";
        trace.setAttribute("d", "");
        return;
      }
      if (e <= 0) {
        night.style.clipPath = "none";
        trace.setAttribute("d", "");
        return;
      }

      const t = reduce ? 0 : (now - t0) / 1000;
      // Loudest halfway through, flat at both ends.
      const amp = reduce ? 0 : Math.sin(Math.PI * e) * Math.min(72, h * 0.075);
      const yEdge = e * h;
      let poly = "";
      let d = "";
      for (let j = 0; j <= POINTS; j++) {
        const x = (j / POINTS) * w;
        const s =
          Math.sin(x * 0.011 + t * 3.1) * 0.5 +
          Math.sin(x * 0.027 - t * 4.7) * 0.32 +
          Math.sin(x * 0.061 + t * 7.3) * 0.18;
        const y = yEdge - s * amp;
        poly += `${x.toFixed(1)}px ${y.toFixed(1)}px,`;
        d += `${j ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      night.style.clipPath = `polygon(${poly}${w}px ${h}px,0px ${h}px)`;
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      trace.setAttribute("d", d);
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (inView) render(now);
    };

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
    });
    observer.observe(section);
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [edge]);

  return (
    <section ref={sectionRef} id="code" aria-label="Code and sound" className="relative h-[320vh]">
      <span id="sound" aria-hidden className="absolute inset-x-0 top-[150vh] h-px" />
      <div ref={stageRef} className="sticky top-0 h-svh overflow-hidden">
        <World
          tone="day"
          name="Kapas3T"
          title="The code stuff."
          body={`${studyYear}-year developer at EPFL and proud member of the LEIT (Labo école IT). Software, networks and the web: projects, stats and habits, live from GitHub.`}
          link="Open Kapas3T"
          href="/code"
          size="text-[clamp(4rem,14.5vw,15.5rem)]"
          width={codeWidth}
          shift={codeShift}
          copy={codeCopy}
        />
        <div ref={nightRef} className="on-night absolute inset-0" style={{ clipPath: "inset(100% 0 0 0)" }}>
          <World
            tone="night"
            name="_CX"
            title="The sound stuff."
            body="Music, sound design and graphic work. Releases, unreleased tracks and the visuals around them."
            link="Open _CX"
            href="#"
            size="text-[clamp(8rem,31vw,33rem)]"
            width={soundWidth}
            shift={soundShift}
            copy={soundCopy}
          />
        </div>
        <svg ref={svgRef} aria-hidden className="pointer-events-none absolute inset-0 size-full">
          <path ref={traceRef} fill="none" stroke="var(--signal)" strokeWidth={1.5} />
        </svg>
      </div>
    </section>
  );
}

function World({
  tone,
  name,
  title,
  body,
  link,
  href,
  size,
  width,
  shift,
  copy,
}: {
  tone: "day" | "night";
  name: string;
  title: string;
  body: string;
  link: string;
  href: string;
  size: string;
  width: MotionValue<number>;
  shift: MotionValue<number>;
  copy: MotionValue<number>;
}) {
  const variation = useMotionTemplate`"wdth" ${width}`;
  const day = tone === "day";
  // _CX has no page yet ("#"), so only a real destination turns the big name into a link.
  const hasPage = href !== "#";

  return (
    <div
      data-surface={tone}
      className={`absolute inset-0 flex flex-col justify-end gap-12 px-page pt-28 pb-8 md:justify-between md:gap-0 md:pt-36 md:pb-10 ${
        day ? "bg-alu text-ink" : "bg-night text-paper"
      }`}
    >
      <motion.div
        style={{ opacity: copy }}
        className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end"
      >
        <div className="max-w-[34ch]">
          <h3 className="text-[1.5rem] leading-tight font-semibold wdth-112">{title}</h3>
          <p className={`mt-2 ${day ? "text-dim-day" : "text-dim-night"}`}>{body}</p>
        </div>
        <Link
          href={href}
          transitionTypes={["nav-forward"]}
          className={`world-cta justify-self-start rounded-full px-7 py-3.5 text-[clamp(1.125rem,1.5vw,1.375rem)] font-semibold md:justify-self-end ${
            day ? "bg-signal text-paper hover:bg-ink" : "bg-signal-night text-night hover:bg-paper"
          }`}
        >
          {link}
        </Link>
      </motion.div>
      <motion.h2
        style={{ fontVariationSettings: variation, y: shift }}
        className={`${size} pb-[0.14em] leading-[0.8] font-extrabold tracking-[-0.025em] whitespace-nowrap`}
      >
        {hasPage ? (
          <Link
            href={href}
            transitionTypes={["nav-forward"]}
            className={`block w-fit transition-colors duration-500 ${day ? "hover:text-signal" : "hover:text-signal-night"}`}
          >
            {name}
          </Link>
        ) : (
          name
        )}
      </motion.h2>
    </div>
  );
}
