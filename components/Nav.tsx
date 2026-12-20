"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// A section of the home page ("#…"), or a page of its own ("/…").
const links = [
  { to: "#about", label: "About", mobile: false },
  { to: "/code", label: "Code", mobile: false },
  { to: "#sound", label: "Sound", mobile: false },
  { to: "#work", label: "Work", mobile: true },
  { to: "#contact", label: "Contact", mobile: true },
];

/**
 * The nav takes the color of whatever surface sits under it: ink on the light code side,
 * paper on the night side. Sections say which they are with data-surface.
 */
export default function Nav() {
  const headerRef = useRef<HTMLElement>(null);
  const [tone, setTone] = useState<"day" | "night">("day");
  const pathname = usePathname();
  const home = pathname === "/";

  useEffect(() => {
    let raf = 0;
    let settle = 0;
    const check = () => {
      raf = 0;
      const header = headerRef.current;
      if (!header) return;
      // The header ignores pointer events, so hit testing finds what is underneath it.
      const under = document.elementFromPoint(window.innerWidth / 2, header.offsetHeight / 2);
      const surface = under?.closest<HTMLElement>("[data-surface]")?.dataset.surface;
      setTone(surface === "night" ? "night" : "day");
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
      // Look again once scrolling stops: the code/sound wipe repaints in its own frame,
      // so the last in-scroll check can see the previous state.
      window.clearTimeout(settle);
      settle = window.setTimeout(check, 120);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [pathname]);

  return (
    <header
      ref={headerRef}
      className={`intro-fade pointer-events-none fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
        home ? "[--intro-delay:1.7s]" : "[--intro-delay:0.2s]"
      } ${tone === "night" ? "on-night text-paper" : "text-ink"}`}
    >
      <nav
        aria-label="Main"
        className="flex items-baseline justify-between px-page pt-5 pb-3 text-[0.9375rem] md:pt-7"
      >
        {home ? (
          <a href="#top" data-nav-logo className="pointer-events-auto font-bold wdth-125">
            kapas
          </a>
        ) : (
          <Link href="/" data-nav-logo className="pointer-events-auto font-bold wdth-125">
            kapas
          </Link>
        )}
        <ul className="flex gap-5 md:gap-8">
          {links.map((link) => {
            const current = link.to === pathname;
            const className = `pointer-events-auto font-medium transition-opacity duration-300 wdth-112 hover:opacity-100 ${
              current ? "opacity-100" : "opacity-70"
            }`;
            return (
              <li key={link.to} className={link.mobile ? undefined : "hidden md:block"}>
                {/* On the home page, sections scroll smoothly in place; elsewhere they load the home page. */}
                {home && link.to.startsWith("#") ? (
                  <a href={link.to} className={className}>
                    {link.label}
                  </a>
                ) : (
                  <Link
                    href={link.to.startsWith("#") ? `/${link.to}` : link.to}
                    aria-current={current ? "page" : undefined}
                    className={className}
                  >
                    {link.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
