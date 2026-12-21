"use client";

import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { usePlayer } from "@/components/player/PlayerProvider";
import SpeedSwitch from "@/components/player/SpeedSwitch";
import { listeningSeconds, rateOf } from "@/components/player/speed";
import { pickFeatured } from "@/lib/cx/featured";
import { formatDuration } from "@/lib/cx/text";
import type { PublicTrack } from "@/lib/cx/types";
import DownloadButton from "./DownloadButton";
import Meter from "./Meter";
import TrackList from "./TrackList";

/** Playing, but the time has not moved for this long: it is loading. */
const WAITING_AFTER_MS = 450;
/** Phones wide enough for the speeds' names in the full-width switch; below, their rates. */
const NAMES = "(min-width: 24rem)";

const subscribeNames = (onChange: () => void) => {
  const query = window.matchMedia(NAMES);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const getNames = () => window.matchMedia(NAMES).matches;
const getServerNames = () => true;

// Fixed time zone, so the server and the browser print the same day.
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Zurich" });

/** "Fm" reads "F minor", "A" reads "A major" (keys are stored short, minor with an "m"). */
const keyName = (key: string) => (key.endsWith("m") ? `${key.slice(0, -1)} minor` : `${key} major`);

/**
 * The _CX page's console (mockup C): a label row, the big meter with the title over it, the transport, then every
 * sound. The meter shows the player's track when it is one of these, else the one the page was opened for.
 */
export default function CxConsole({ tracks, initialId }: { tracks: PublicTrack[]; initialId: string | null }) {
  return tracks.length === 0 ? <Empty /> : <Console tracks={tracks} initialId={initialId} />;
}

function Console({ tracks, initialId }: { tracks: PublicTrack[]; initialId: string | null }) {
  const { track: playerTrack, playing, duration: elementDuration, speed, play, toggle, getTime } = usePlayer();
  const names = useSyncExternalStore(subscribeNames, getNames, getServerNames);
  const current = playerTrack ? tracks.find((t) => t.id === playerTrack.id) : undefined;
  const shown = current ?? tracks.find((t) => t.id === initialId) ?? tracks[0];
  const active = current !== undefined;
  const isPlaying = active && playing;
  const rate = rateOf(speed);
  const duration = active && elementDuration > 0 ? elementDuration : (shown.durationMs ?? 0) / 1000;
  const total = formatDuration(listeningSeconds(duration, rate));

  const label = shown.kind === "released" ? "Released" : shown.id === pickFeatured(tracks)?.id ? "Latest unreleased" : "Unreleased";
  const details = [
    shown.publishedAt && DATE.format(new Date(shown.publishedAt)),
    shown.bpm != null && `${shown.bpm} BPM`,
    shown.key && keyName(shown.key),
  ].filter((d): d is string => Boolean(d));

  const playRef = useRef<HTMLButtonElement>(null);
  const timeRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // The time readouts, written from a requestAnimationFrame loop while this track plays (no React state per frame).
  // Time that stands still while playing means loading: an arc turns around the play button.
  useEffect(() => {
    const button = playRef.current;
    const write = (t: number) => {
      const text = formatDuration(listeningSeconds(t, rate));
      for (const el of timeRefs.current) if (el && el.textContent !== text) el.textContent = text;
    };
    if (!active) {
      write(0);
      return;
    }
    write(getTime());
    if (!playing) {
      const id = window.setInterval(() => write(getTime()), 250);
      return () => window.clearInterval(id);
    }
    let raf = 0;
    let last = -1;
    let since = performance.now();
    const loop = (now: number) => {
      const t = getTime();
      if (t !== last) {
        last = t;
        since = now;
        button?.removeAttribute("data-waiting");
      } else if (now - since > WAITING_AFTER_MS) {
        button?.setAttribute("data-waiting", "");
      }
      write(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      button?.removeAttribute("data-waiting");
    };
  }, [active, playing, rate, getTime, shown.id]);

  const time = (slot: number) => (
    <>
      <span
        ref={(el) => {
          timeRefs.current[slot] = el;
        }}
      >
        0:00
      </span>
      {" / "}
      {total}
    </>
  );

  return (
    <div className="cx-console">
      <div className="cx-rise flex items-baseline justify-between gap-6 [--rise:0]">
        <p key={shown.id} className="cx-swap text-[0.8125rem] text-dim-night wdth-112 md:text-[0.9375rem]">
          <span className="font-semibold text-signal-night">{label}</span>
          {details.map((d) => ` · ${d}`)}
        </p>
        <p aria-hidden className="shrink-0 text-[0.9375rem] text-dim-night tabular-nums max-md:hidden">
          {time(0)}
        </p>
      </div>

      <div className="relative mt-8 md:mt-12">
        <Meter track={shown} active={active} queue={tracks} />
        {/* Over the meter's foot from 768 px (clicks go through to the bars), under it on phones. */}
        <h2
          key={shown.id}
          className="cx-title pointer-events-none mt-5 font-extrabold wdth-125 md:absolute md:bottom-0 md:left-0 md:mt-0 md:max-w-[88%]"
          style={{ "--len": Math.max(8, shown.title.length) } as CSSProperties}
        >
          {shown.title.split(/\s+/).filter(Boolean).map((word, i) => (
            <span key={i}>
              {i > 0 && " "}
              <span className="cx-word-clip">
                <span className="cx-word" style={{ "--i": i } as CSSProperties}>
                  {word}
                </span>
              </span>
            </span>
          ))}
        </h2>
      </div>

      <div className="cx-rise mt-6 flex items-center gap-4 [--rise:2] md:mt-9 md:gap-6">
        <button
          ref={playRef}
          type="button"
          onClick={() => (active ? toggle() : play(shown, tracks))}
          aria-label={`${isPlaying ? "Pause" : "Play"} ${shown.title}`}
          data-playing={isPlaying || undefined}
          className="cx-play player-play relative grid size-14 shrink-0 place-items-center rounded-full bg-signal-night text-night md:size-16"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="player-icon player-icon-play col-start-1 row-start-1 size-6 translate-x-0.5">
            <path d="M7 5v14l12-7z" fill="currentColor" />
          </svg>
          <svg aria-hidden viewBox="0 0 24 24" className="player-icon player-icon-pause col-start-1 row-start-1 size-6">
            <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
          </svg>
          <svg aria-hidden viewBox="0 0 48 48" className="player-ring pointer-events-none absolute -inset-1.5 text-signal-night">
            <circle cx="24" cy="24" r="23" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeDasharray="34 112" />
          </svg>
        </button>
        <p aria-hidden className="text-[0.9375rem] text-dim-night tabular-nums md:hidden">
          {time(1)}
        </p>
        <SpeedSwitch className="max-md:hidden" />
        <div className="ml-auto flex items-center">
          <DownloadButton key={shown.id} track={shown} />
        </div>
      </div>
      <SpeedSwitch compact={!names} className="cx-rise mt-5 w-full [--rise:3] md:hidden" />

      <div className="mt-16 md:mt-24">
        <TrackList tracks={tracks} />
      </div>
    </div>
  );
}

/** No sound published yet: a flat meter waiting for a signal. */
function Empty() {
  return (
    <div className="cx-console">
      <p className="cx-rise text-[0.9375rem] font-semibold text-signal-night wdth-112 [--rise:0]">_CX</p>
      <div aria-hidden className="mt-8 flex h-[clamp(7.5rem,34vw,10rem)] items-end gap-[3px] md:mt-12 md:h-[clamp(12rem,24vw,22rem)] md:gap-1">
        {Array.from({ length: 64 }, (_, i) => (
          <span key={i} className={`cx-idle-bar ${i % 2 ? "max-md:hidden" : ""}`} style={{ "--d": i / 63 } as CSSProperties} />
        ))}
      </div>
      <h2 className="cx-rise mt-8 text-[clamp(2.5rem,6.4vw,7rem)] leading-[0.88] font-extrabold tracking-[-0.015em] wdth-125 [--rise:1]">
        Nothing here yet.
      </h2>
      <p className="cx-rise mt-4 text-[clamp(1.125rem,1.6vw,1.5rem)] text-dim-night wdth-112 [--rise:2]">Come back soon.</p>
    </div>
  );
}
