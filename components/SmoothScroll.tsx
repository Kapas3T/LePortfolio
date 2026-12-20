"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

/** Inertial scrolling for the whole page. Lenis turns itself off for reduced motion. */
export default function SmoothScroll() {
  useEffect(() => {
    // stopInertiaOnNavigate: a link to another page (or to a home section from it)
    // must not be overridden by the glide still running from the last wheel flick.
    const lenis = new Lenis({ autoRaf: true, lerp: 0.085, anchors: true, stopInertiaOnNavigate: true });
    return () => lenis.destroy();
  }, []);

  return null;
}
