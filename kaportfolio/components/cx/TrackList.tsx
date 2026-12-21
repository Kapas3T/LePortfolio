"use client";

import type { CSSProperties } from "react";
import { usePlayer } from "@/components/player/PlayerProvider";
import { listeningSeconds, rateOf } from "@/components/player/speed";
import { formatDuration } from "@/lib/cx/text";
import type { DownloadMode, PublicTrack } from "@/lib/cx/types";

const DOWNLOAD_LABEL: Record<DownloadMode, string> = {
  stream_only: "Stream only",
  code: "With code",
  open: "Free download",
};

// Phones: the title and the download icon, then "BPM · key · length" below. From 768 px, the console's columns.
const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 md:grid-cols-[2.25rem_minmax(0,1fr)_6.5rem_3rem_3.25rem_3.75rem_8rem] lg:gap-x-6";

/**
 * Every published sound, newest first, as a dense list like a music app's. A row plays its track with the list as
 * the queue (or pauses it, if it is the one playing); the playing row is lit. Releases link out to Spotify and
 * SoundCloud. Lengths are listening times, so they follow the speed.
 */
export default function TrackList({ tracks }: { tracks: PublicTrack[] }) {
  const { track: current, playing, speed, play, toggle } = usePlayer();
  const rate = rateOf(speed);

  return (
    <div className="cx-list">
      <h2 className="sr-only">All sounds</h2>
      <div aria-hidden className={`${ROW} cx-rise max-md:hidden pb-2 text-[0.75rem] text-dim-night wdth-112`}>
        <span>#</span>
        <span>Title</span>
        <span>Status</span>
        <span>BPM</span>
        <span>Key</span>
        <span>Length</span>
        <span>Download</span>
      </div>
      <ol className="border-b border-paper/12">
        {tracks.map((t, i) => {
          const isCurrent = current?.id === t.id;
          const length = formatDuration(listeningSeconds((t.durationMs ?? 0) / 1000, rate));
          const meta = [t.bpm != null && `${t.bpm} BPM`, t.key, length].filter(Boolean).join(" · ");
          // The playing row is lit whole; the others keep their details dim.
          const dim = isCurrent ? "" : "text-dim-night";
          return (
            <li
              key={t.id}
              className={`cx-row relative ${ROW} border-t border-paper/12 py-3.5 text-[0.9375rem] tabular-nums md:py-3 ${
                isCurrent ? "text-signal-night" : ""
              }`}
              style={{ "--i": Math.min(i, 12) } as CSSProperties}
            >
              <span aria-hidden className="cx-row-bg pointer-events-none absolute inset-y-0 -inset-x-3 rounded-md bg-paper/[0.045]" />

              <span aria-hidden className="relative max-md:hidden">
                <span className="cx-row-idle">
                  {isCurrent ? <Equalizer playing={playing} /> : <span className="text-dim-night">{String(i + 1).padStart(2, "0")}</span>}
                </span>
                <span className="cx-row-hover absolute top-1/2 left-0 -translate-y-1/2">
                  {isCurrent && playing ? <PauseGlyph /> : <PlayGlyph />}
                </span>
              </span>

              <span className="min-w-0">
                <button
                  type="button"
                  onClick={() => (isCurrent ? toggle() : play(t, tracks))}
                  className="cx-row-button text-left font-semibold [overflow-wrap:anywhere] after:absolute after:-inset-x-3 after:inset-y-0 after:rounded-md"
                >
                  <span className="sr-only">{isCurrent && playing ? "Pause " : "Play "}</span>
                  {t.title}
                </button>
                <ReleaseLinks track={t} className="ml-4 inline-flex gap-3 text-[0.8125rem] max-md:hidden" />
              </span>

              <span className={`max-md:hidden ${dim}`}>{t.kind === "released" ? "Released" : "Unreleased"}</span>
              <span className={`max-md:hidden ${dim}`}>{t.bpm ?? "–"}</span>
              <span className={`max-md:hidden ${dim}`}>{t.key ?? "–"}</span>
              <span className={`max-md:hidden ${dim}`}>{length}</span>
              <span className={`whitespace-nowrap max-md:hidden ${dim}`}>
                <DownloadIcon mode={t.downloadMode} className="mr-1.5" />
                {DOWNLOAD_LABEL[t.downloadMode]}
              </span>

              {/* Phones: the download icon at the end of the title line, the details on a second line. */}
              <span className={`self-center md:hidden ${dim}`}>
                <DownloadIcon mode={t.downloadMode} />
                <span className="sr-only">{DOWNLOAD_LABEL[t.downloadMode]}</span>
              </span>
              <span className={`col-span-2 mt-0.5 flex flex-wrap gap-x-3 text-[0.8125rem] md:hidden ${dim}`}>
                <span>{meta}</span>
                <ReleaseLinks track={t} className="inline-flex gap-3" />
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ReleaseLinks({ track, className }: { track: PublicTrack; className: string }) {
  const links = [
    { name: "Spotify", href: track.spotifyUrl },
    { name: "SoundCloud", href: track.soundcloudUrl },
  ].filter((l): l is { name: string; href: string } => Boolean(l.href));
  if (links.length === 0) return null;
  return (
    <span className={className}>
      {links.map((l) => (
        <a
          key={l.name}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          className="relative z-10 font-medium text-dim-night transition-colors duration-300 wdth-112 hover:text-paper"
        >
          {l.name} <span aria-hidden>↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ))}
    </span>
  );
}

function DownloadIcon({ mode, className = "" }: { mode: DownloadMode; className?: string }) {
  if (mode === "stream_only") return null;
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline size-3.5 align-[-0.15em] ${className}`}
    >
      {mode === "code" ? (
        <>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </>
      ) : (
        <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
      )}
    </svg>
  );
}

/** The playing row's number: three bars that bounce while the sound plays and rest when it pauses. */
function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span className="cx-eq inline-flex h-3 items-end gap-[2px]" data-playing={playing || undefined}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="block h-full w-[3px] rounded-[1px] bg-current" style={{ "--i": i } as CSSProperties} />
      ))}
    </span>
  );
}

function PlayGlyph() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-3.5">
      <path d="M7 5v14l12-7z" fill="currentColor" />
    </svg>
  );
}

function PauseGlyph() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-3.5">
      <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
    </svg>
  );
}
