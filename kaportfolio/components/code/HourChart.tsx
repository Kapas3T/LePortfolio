"use client";

import { useState, type CSSProperties } from "react";
import InView from "@/components/InView";

const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
const commitsLabel = (n: number) => (n === 1 ? "1 commit" : `${n} commits`);

/**
 * Commits by hour of the day: one column per hour, one hue, the peak labelled on its cap.
 * Hover a column for its count; a table carries every value for screen readers.
 */
export default function HourChart({ hours }: { hours: number[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...hours);
  const peak = hours.indexOf(max);

  return (
    <InView className="relative">
      <div className="relative flex h-56 items-end gap-[2px] border-b border-ink/20" onPointerLeave={() => setActive(null)}>
        {hours.map((count, h) => (
          <div
            key={h}
            className="relative flex h-full flex-1 items-end justify-center"
            onPointerEnter={() => setActive(h)}
          >
            {h === peak && max > 0 && (
              <span
                className="absolute mb-1.5 text-[0.8125rem] font-semibold"
                style={{ bottom: `${(count / max) * 100}%` }}
              >
                {count}
              </span>
            )}
            <div
              className={`grow-y w-full max-w-6 rounded-t-[4px] transition-colors duration-200 ${
                active === h ? "bg-ink" : "bg-signal"
              }`}
              style={{ height: `${(count / max) * 100}%`, "--d": h } as CSSProperties}
            />
          </div>
        ))}
        {active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-full z-10 mb-3 -translate-x-1/2 rounded-md bg-ink px-3 py-2 whitespace-nowrap text-paper"
            style={{ left: `${((active + 0.5) / 24) * 100}%` }}
          >
            <span className="block text-[0.9375rem] font-semibold">{commitsLabel(hours[active])}</span>
            <span className="block text-[0.8125rem] text-dim-night">
              {hourLabel(active)} to {hourLabel((active + 1) % 24)}
            </span>
          </div>
        )}
      </div>
      <div aria-hidden className="mt-2 flex text-[0.8125rem] text-dim-day tabular-nums">
        {hours.map((_, h) => (
          <span key={h} className="flex-1 text-center">
            {h % 6 === 0 ? hourLabel(h) : ""}
          </span>
        ))}
      </div>

      <table className="sr-only">
        <caption>Commits per hour of the day</caption>
        <thead>
          <tr>
            <th scope="col">Hour</th>
            <th scope="col">Commits</th>
          </tr>
        </thead>
        <tbody>
          {hours.map((count, h) => (
            <tr key={h}>
              <th scope="row">{hourLabel(h)}</th>
              <td>{count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </InView>
  );
}
