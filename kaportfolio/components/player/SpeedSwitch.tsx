"use client";

import { useRef, type KeyboardEvent } from "react";
import { usePlayer } from "./PlayerProvider";
import { SPEEDS } from "./speed";

/**
 * The four speeds as one radio group. The options share one width, so the pill under the
 * active one only has to slide (a transform) from one to the next.
 * compact shows the rates (0.7×) where the names cannot fit; the name stays in aria-label and title.
 */
export default function SpeedSwitch({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const { speed, setSpeed } = usePlayer();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const active = Math.max(0, SPEEDS.findIndex((s) => s.id === speed));

  // Arrows move the choice, as in any radio group; focus follows it.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = SPEEDS.length - 1;
    const to =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? Math.min(last, active + 1)
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? Math.max(0, active - 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (to === null) return;
    e.preventDefault();
    setSpeed(SPEEDS[to].id);
    buttons.current[to]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Speed"
      onKeyDown={onKeyDown}
      className={`relative inline-grid grid-cols-[repeat(4,1fr)] rounded-full border border-paper/15 p-[3px] ${className}`}
    >
      <span
        aria-hidden
        className="speed-pill pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/4)] rounded-full bg-paper/14"
        style={{ transform: `translateX(${active * 100}%)` }}
      />
      {SPEEDS.map((s, i) => (
        <button
          key={s.id}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === active}
          aria-label={s.label}
          title={compact ? s.label : undefined}
          tabIndex={i === active ? 0 : -1}
          onClick={() => setSpeed(s.id)}
          className={`relative rounded-full px-2 py-1 text-[0.75rem] leading-tight font-medium whitespace-nowrap tabular-nums transition-colors duration-300 ${
            compact ? "wdth-100" : "wdth-88"
          } ${i === active ? "text-paper" : "text-dim-night hover:text-paper"}`}
        >
          {compact ? `${s.rate}×` : s.label}
        </button>
      ))}
    </div>
  );
}
