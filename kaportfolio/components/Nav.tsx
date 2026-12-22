"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { getLenis } from "@/components/SmoothScroll";

// A section of the home page ("#…"), or a page of its own ("/…").
const links = [
  { to: "#about", label: "About" },
  { to: "/code", label: "Code" },
  { to: "/cx", label: "Sound" },
  { to: "#work", label: "Work" },
  { to: "#contact", label: "Contact" },
];

// Page transitions (globals.css): the code and sound pages are one step deeper, everything else leads back home.
const direction = (href: string) => [href === "/code" || href === "/cx" ? "nav-forward" : "nav-back"];

// A page's own link, also lit on the pages under it (/cx/<slug> belongs to Sound).
const isHere = (to: string, pathname: string) => to.startsWith("/") && (pathname === to || pathname.startsWith(`${to}/`));

type Tone = "day" | "night";

/**
 * The tone a page has under the nav before hit testing can tell: the sound pages and the admin are night from top
 * to bottom. It is the server's first paint (no light band over a night page while the page loads) and the answer
 * when hit testing never finds the page.
 */
export const routeTone = (pathname: string): Tone => (/^\/(cx|admin)(\/|$)/.test(pathname) ? "night" : "day");

/**
 * The nav takes the color of whatever surface sits under it: ink on the light code side,
 * paper on the night side. Sections say which they are with data-surface. A scrim of that
 * surface sits behind it, so content scrolling up never runs into the links.
 * On phones the links live in a full-screen menu.
 */
export default function Nav() {
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef(0);
  const pathname = usePathname();
  const [tone, setTone] = useState<Tone>(() => routeTone(pathname));
  const [menuOpen, setMenuOpen] = useState(false);
  const home = pathname === "/";

  useEffect(() => {
    let raf = 0;
    let settle = 0;
    let retry = 0;
    let retries = 30;
    const check = () => {
      raf = 0;
      window.clearTimeout(retry);
      const header = headerRef.current;
      if (!header) return;
      // The header ignores pointer events, so hit testing finds what is underneath it.
      const under = document.elementFromPoint(window.innerWidth / 2, header.offsetHeight / 2);
      // Just after a link, the hit lands on the page itself: a page transition takes the hit testing while it runs,
      // and the new page may not be drawn yet. Look again shortly (for up to 3 s), then go by the route.
      if (!under || under === document.documentElement || under === document.body) {
        if (retries-- > 0) retry = window.setTimeout(check, 100);
        else setTone(routeTone(pathname));
        return;
      }
      const surface = under.closest<HTMLElement>("[data-surface]")?.dataset.surface;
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
      window.clearTimeout(retry);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [pathname]);

  const openMenu = () => {
    const menu = menuRef.current;
    if (!menu || menu.open) return;
    window.clearTimeout(closeTimer.current);
    menu.dataset.state = "open";
    menu.showModal();
    getLenis()?.stop();
    setMenuOpen(true);
  };

  // Plays the menu's exit, then closes it; onClose does the rest.
  const closeMenu = () => {
    const menu = menuRef.current;
    if (!menu?.open) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      menu.close();
      return;
    }
    menu.dataset.state = "closing";
    closeTimer.current = window.setTimeout(() => menu.close(), 220);
  };

  // Following a link closes the menu at once, and gives the scroll back first,
  // so Lenis can glide to a section of this page.
  const leaveMenu = () => {
    window.clearTimeout(closeTimer.current);
    getLenis()?.start();
    menuRef.current?.close();
  };

  // A new page, or a screen wide enough for the inline links, closes the menu.
  useEffect(() => {
    const menu = menuRef.current;
    const wide = window.matchMedia("(min-width: 48rem)");
    const close = () => {
      getLenis()?.start();
      menu?.close();
    };
    const onChange = () => wide.matches && close();
    close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [pathname]);

  return (
    <>
      <header
        ref={headerRef}
        style={{ viewTransitionName: "site-header" }}
        className={`intro-fade pointer-events-none fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
          home ? "[--intro-delay:1.7s]" : "[--intro-delay:0.2s]"
        } ${tone === "night" ? "on-night text-paper" : "text-ink"}`}
      >
        <div aria-hidden className={`nav-scrim nav-scrim-day ${tone === "day" ? "" : "opacity-0"}`} />
        <div aria-hidden className={`nav-scrim nav-scrim-night ${tone === "night" ? "" : "opacity-0"}`} />

        <nav
          aria-label="Main"
          className="relative flex items-baseline justify-between px-page pt-5 pb-3 text-[0.9375rem] md:pt-7"
        >
          <Logo home={home} dock className="pointer-events-auto font-bold wdth-125" />

          <ul className="hidden gap-8 md:flex">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  {...link}
                  home={home}
                  pathname={pathname}
                  className={`pointer-events-auto font-medium transition-opacity duration-300 wdth-112 hover:opacity-100 ${
                    isHere(link.to, pathname) ? "opacity-100" : "opacity-70"
                  }`}
                />
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={openMenu}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            className="pointer-events-auto font-medium wdth-112 md:hidden"
          >
            Menu
          </button>
        </nav>
      </header>

      {/* The phone menu: a modal dialog, so focus stays inside and Escape closes it. */}
      <dialog
        ref={menuRef}
        id="site-menu"
        aria-label="Menu"
        data-lenis-prevent
        className="site-menu on-night bg-night text-paper"
        onCancel={(e) => {
          e.preventDefault();
          closeMenu();
        }}
        onClose={() => {
          window.clearTimeout(closeTimer.current);
          getLenis()?.start();
          setMenuOpen(false);
        }}
      >
        <div className="flex min-h-full flex-col">
          <div className="flex items-baseline justify-between px-page pt-5 pb-3 text-[0.9375rem]">
            <Logo home={home} className="font-bold wdth-125" onClick={leaveMenu} />
            <button type="button" onClick={closeMenu} className="font-medium wdth-112">
              Close
            </button>
          </div>

          <ul className="mt-auto px-page pb-[12vh]">
            {links.map((link, i) => (
              <li key={link.to} className="site-menu-item" style={{ "--i": i } as CSSProperties}>
                <NavLink
                  {...link}
                  home={home}
                  pathname={pathname}
                  onClick={leaveMenu}
                  className={`block py-1 text-[clamp(2.75rem,13vw,4.5rem)] leading-[1.02] font-bold tracking-[-0.02em] wdth-118 ${
                    isHere(link.to, pathname) ? "text-signal-night" : ""
                  }`}
                />
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}

type NavLinkProps = {
  to: string;
  label: string;
  home: boolean;
  pathname: string;
  className: string;
  onClick?: () => void;
};

function NavLink({ to, label, home, pathname, className, onClick }: NavLinkProps) {
  // On the home page, sections scroll smoothly in place; elsewhere they load the home page.
  if (home && to.startsWith("#")) {
    return (
      <a href={to} className={className} onClick={onClick}>
        {label}
      </a>
    );
  }
  const href = to.startsWith("#") ? `/${to}` : to;
  return (
    <Link
      href={href}
      transitionTypes={direction(href)}
      aria-current={to === pathname ? "page" : undefined}
      className={className}
      onClick={onClick}
    >
      {label}
    </Link>
  );
}

/** dock: the header's logo, where the hero name lands (Hero.tsx finds it by data-nav-logo). */
function Logo({ home, className, dock = false, onClick }: { home: boolean; className: string; dock?: boolean; onClick?: () => void }) {
  const marker = dock ? { "data-nav-logo": "" } : {};
  return home ? (
    <a href="#top" {...marker} className={className} onClick={onClick}>
      kapas
    </a>
  ) : (
    <Link href="/" transitionTypes={direction("/")} {...marker} className={className} onClick={onClick}>
      kapas
    </Link>
  );
}
