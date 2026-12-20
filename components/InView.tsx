"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Marks its subtree with data-reveal="go" the first time it scrolls into view.
 * CSS in globals.css (.grow-x, .grow-y, .pop) plays the entrance from there.
 */
export default function InView({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} data-reveal={seen ? "go" : "wait"} className={className}>
      {children}
    </div>
  );
}
