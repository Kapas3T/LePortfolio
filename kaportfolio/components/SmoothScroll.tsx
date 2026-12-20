"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

let instance: Lenis | null = null;

/** The page's Lenis, for pausing the scroll (the mobile menu does) or scrolling in code. */
export const getLenis = () => instance;

/** Inertial scrolling for the whole page. Lenis turns itself off for reduced motion. */
export default function SmoothScroll() {
  useEffect(() => {
    // stopInertiaOnNavigate: a link to another page (or to a home section from it)
    // must not be overridden by the glide still running from the last wheel flick.
    const lenis = new Lenis({ autoRaf: true, lerp: 0.085, anchors: true, stopInertiaOnNavigate: true });
    instance = lenis;
    return () => {
      instance = null;
      lenis.destroy();
    };
  }, []);

  return null;
}
