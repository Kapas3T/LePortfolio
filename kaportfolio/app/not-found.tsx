import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import PageTransition from "@/components/PageTransition";

export const metadata: Metadata = {
  title: "404 · kapas",
};

/*
  The 404 is set like the hero: the code rises from the signal line,
  then keeps pulsing like a level meter on a track that isn't there.
*/
export default function NotFound() {
  return (
    <PageTransition>
      <main
        data-surface="night"
        className="on-night @container flex min-h-svh flex-col justify-end gap-14 bg-night px-page pt-28 pb-[9vh] text-paper md:justify-between md:gap-0 md:pt-36 md:pb-[7vh]"
      >
        <div className="intro-fade max-w-[40rem] [--intro-delay:0.9s]">
          <h1 className="text-[clamp(1.75rem,3.4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.015em] wdth-118">
            This one is still unreleased.
          </h1>
          <p className="mt-3 max-w-[46ch] text-dim-night">
            The page you asked for doesn&apos;t exist, or it moved. Nothing is broken on your side.
          </p>
          <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-[1.125rem] font-medium wdth-112">
            <Link href="/" transitionTypes={["nav-back"]} className="sweep-link pb-0.5 text-signal-night">
              Back to the start
            </Link>
            <Link href="/code" transitionTypes={["nav-forward"]} className="sweep-link pb-0.5">
              Open Kapas3T
            </Link>
          </p>
        </div>

        <div aria-hidden>
          <div className="not-found-code flex w-fit">
            {[..."404"].map((ch, i) => (
              <span key={i} className="hero-clip">
                <span className="hero-rise" style={{ "--i": i } as CSSProperties}>
                  <span className="meter-idle" style={{ "--i": i } as CSSProperties}>
                    {ch}
                  </span>
                </span>
              </span>
            ))}
          </div>
          <div className="hero-line h-[2px] bg-signal-night" />
        </div>
      </main>
    </PageTransition>
  );
}
