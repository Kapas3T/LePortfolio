"use client";

import Image from "next/image";
import { useState, type PointerEvent } from "react";
import { motion, useMotionValue, useSpring, useTransform, useVelocity } from "motion/react";

type Project = {
  title: string;
  kind: string;
  year: string;
  /** The public repository. Without one, the row is not a link. */
  href?: string;
  /** The preview that follows the pointer: 704 × 480 in public/work, made from the project's own screenshots. */
  image: string;
};

const WORK: Project[] = [
  { title: "Kompressor", kind: "Audio software", year: "2026", href: "https://github.com/Kapas3T/kompressor", image: "/work/kompressor.jpg" },
  { title: "Me app", kind: "Android app", year: "2026", href: "https://github.com/Kapas3T/me-app", image: "/work/me-app.jpg" },
  { title: "Mazout scraper", kind: "Scraper and dashboard", year: "2026", href: "https://github.com/Kapas3T/mazoutScraper", image: "/work/mazout-scraper.jpg" },
  // Its repository is private, so there is nothing to open yet.
  { title: "This website", kind: "Code and design", year: "2026", image: "/work/this-website.jpg" },
  { title: "Pisible", kind: "Infrastructure", year: "2026", href: "https://github.com/Kapas3T/pisible", image: "/work/pisible.jpg" },
];

const ROW =
  "work-row grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 border-t border-paper/15 py-5 md:grid-cols-[minmax(0,1fr)_13rem_4rem] md:py-7";

export default function WorkList() {
  const [active, setActive] = useState<number | null>(null);
  // The last project hovered: its picture stays while the preview closes.
  const [shown, setShown] = useState(0);

  // The preview trails the pointer on a spring and leans into fast moves.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 28, mass: 0.6 });
  const sy = useSpring(y, { stiffness: 260, damping: 28, mass: 0.6 });
  const rotate = useTransform(useVelocity(sx), [-1800, 1800], [-9, 9], { clamp: true });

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
    setShown(i);
  };

  return (
    <section id="work" data-surface="night" className="on-night bg-night px-page pt-32 pb-28 text-paper md:pt-44 md:pb-36">
      <h2 className="mb-10 text-[clamp(1.5rem,2.4vw,2.25rem)] font-semibold wdth-112 md:mb-14">Selected work</h2>

      <ul
        className="work-list border-b border-paper/15"
        onPointerMove={follow}
        onPointerLeave={() => setActive(null)}
      >
        {WORK.map((project, i) => {
          const cells = (
            <>
              <span className="work-name text-[clamp(1.75rem,4.2vw,4rem)] leading-[0.95] font-semibold tracking-[-0.01em]">
                {project.title}
              </span>
              <span className="hidden text-dim-night md:block">{project.kind}</span>
              <span className="text-right text-dim-night tabular-nums">{project.year}</span>
            </>
          );
          return (
            <li key={project.title}>
              {project.href ? (
                <a
                  href={project.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onPointerEnter={enter(i)}
                  className={ROW}
                >
                  {cells}
                  <span className="sr-only">, on GitHub (opens in a new tab)</span>
                </a>
              ) : (
                <div onPointerEnter={enter(i)} className={ROW}>
                  {cells}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Hidden on touch screens, where its lazy images are then never downloaded. */}
      <motion.div
        aria-hidden
        className="fine-pointer-only pointer-events-none fixed top-0 left-0 z-40"
        style={{ x: sx, y: sy, rotate }}
      >
        <motion.div
          className="relative -mt-[7.5rem] h-[15rem] w-[22rem] origin-left overflow-hidden rounded-md bg-ink"
          initial={false}
          animate={active === null ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
        >
          {WORK.map((project, i) => (
            <Image
              key={project.image}
              src={project.image}
              alt=""
              fill
              sizes="22rem"
              className={`object-cover transition-opacity duration-300 ${shown === i ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </motion.div>
      </motion.div>
    </section>
  );
}
