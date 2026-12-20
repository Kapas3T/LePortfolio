"use client";

import { useEffect, useRef } from "react";
import { animate } from "motion/react";

const format = (n: number) => Math.round(n).toLocaleString("en-US");

/** A number that counts up from zero the first time it is seen. The server HTML holds the real value. */
export default function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || value === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.textContent = "0";
    let stop: (() => void) | undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const controls = animate(0, value, {
        duration: 1.4,
        ease: [0.16, 1, 0.3, 1],
        onUpdate: (v) => {
          el.textContent = format(v);
        },
      });
      stop = () => controls.stop();
    });
    io.observe(el);
    return () => {
      io.disconnect();
      stop?.();
      el.textContent = format(value);
    };
  }, [value]);

  return <span ref={ref}>{format(value)}</span>;
}
