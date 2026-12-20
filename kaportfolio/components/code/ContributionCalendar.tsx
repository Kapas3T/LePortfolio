"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Day } from "@/lib/github";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const label = (day: Day) => {
  const weekday = WEEKDAYS[(new Date(`${day.date}T00:00:00Z`).getUTCDay() + 6) % 7];
  return `${weekday} ${Number(day.date.slice(8, 10))} ${MONTHS_LONG[Number(day.date.slice(5, 7)) - 1]}`;
};
const amount = (n: number) => (n === 0 ? "No contributions" : n === 1 ? "1 contribution" : `${n} contributions`);

type Props = {
  weeks: (Day | null)[][];
  months: { label: string; col: number }[];
  total: number;
};

/**
 * The last year of contributions as a heat grid, one column per week (Monday on top).
 * One hue, light to dark. Hover or use the arrow keys for a day's count; a table carries
 * the monthly totals for screen readers.
 */
export default function ContributionCalendar({ weeks, months, total }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [active, setActive] = useState<{ w: number; d: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);

  // On narrow screens the grid scrolls sideways; start on the most recent weeks.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    if (wrapRef.current) io.observe(wrapRef.current);
    return () => io.disconnect();
  }, []);

  const place = (cell: Element) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const a = wrap.getBoundingClientRect();
    const b = cell.getBoundingClientRect();
    setTip({ x: b.left - a.left + b.width / 2, y: b.top - a.top });
  };

  const show = (w: number, d: number) => {
    setActive({ w, d });
    const cell = wrapRef.current?.querySelector(`[data-w="${w}"][data-d="${d}"]`);
    if (cell) place(cell);
    return cell;
  };

  const hide = () => {
    setActive(null);
    setTip(null);
  };

  const onPointerOver = (e: PointerEvent) => {
    const cell = (e.target as Element).closest<HTMLElement>("[data-w]");
    if (cell) show(Number(cell.dataset.w), Number(cell.dataset.d));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    let { w, d } = active ?? lastDay(weeks);
    // Step over the empty padding before the first day and after today.
    for (let guard = 0; guard < 400; guard++) {
      w += move[0];
      d += move[1];
      if (d < 0) {
        d = 6;
        w--;
      } else if (d > 6) {
        d = 0;
        w++;
      }
      if (w < 0 || w >= weeks.length) return;
      if (weeks[w][d]) break;
    }
    show(w, d)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const activeDay = active ? weeks[active.w]?.[active.d] : null;
  const monthly = monthTotals(weeks);

  return (
    <div ref={wrapRef} className="relative" data-reveal={seen ? "go" : "wait"}>
      <div ref={scrollRef} className="-mx-page overflow-x-auto px-page pt-1 pb-2 [scrollbar-width:thin]">
        <div
          role="group"
          tabIndex={0}
          aria-label={`${total} contributions in the last year. Use the arrow keys to read single days.`}
          onPointerOver={onPointerOver}
          onPointerLeave={hide}
          onFocus={() => {
            if (!active) {
              const last = lastDay(weeks);
              show(last.w, last.d);
            }
          }}
          onBlur={hide}
          onKeyDown={onKeyDown}
          className="grid min-w-[46rem] gap-x-[3px] rounded-sm"
          style={{ gridTemplateColumns: `2.25rem repeat(${weeks.length}, minmax(0, 1fr))` }}
        >
          {months.map((m) => (
            <span
              key={`${m.label}-${m.col}`}
              aria-hidden
              className="pb-1 text-[0.8125rem] whitespace-nowrap text-dim-day"
              style={{ gridColumn: m.col + 2, gridRow: 1 }}
            >
              {m.label}
            </span>
          ))}
          <span aria-hidden className="grid grid-rows-7 gap-[3px] text-[0.8125rem] leading-none text-dim-day" style={{ gridRow: 2 }}>
            {["Mon", "", "Wed", "", "Fri", "", ""].map((name, i) => (
              <span key={i} className="self-center">
                {name}
              </span>
            ))}
          </span>
          {/* One element per week, so the entrance animates 53 columns rather than 371 cells. */}
          {weeks.map((week, w) => (
            <span
              key={w}
              className="cal-col grid grid-rows-7 gap-[3px]"
              style={{ gridColumn: w + 2, gridRow: 2, "--col": w } as CSSProperties}
            >
              {week.map((day, d) =>
                day ? (
                  <span
                    key={day.date}
                    data-w={w}
                    data-d={d}
                    className={`cal-cell aspect-square rounded-[3px] ${active?.w === w && active?.d === d ? "is-active" : ""}`}
                    style={{ background: `var(--cal-${Math.min(4, Math.max(0, day.level))})` }}
                  />
                ) : (
                  <span key={`pad-${d}`} className="aspect-square" />
                ),
              )}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-end gap-2 text-[0.8125rem] text-dim-day" aria-hidden>
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className="size-[11px] rounded-[3px]" style={{ background: `var(--cal-${l})` }} />
        ))}
        <span>More</span>
      </div>

      {activeDay && tip && (
        <div
          role="status"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-md bg-ink px-3 py-2 whitespace-nowrap text-paper shadow-[0_10px_30px_-14px_rgb(16_18_24/0.7)]"
          style={{ left: tip.x, top: tip.y }}
        >
          <span className="block text-[0.9375rem] font-semibold">{amount(activeDay.count)}</span>
          <span className="block text-[0.8125rem] text-dim-night">{label(activeDay)}</span>
        </div>
      )}

      <table className="sr-only">
        <caption>Contributions per month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Contributions</th>
          </tr>
        </thead>
        <tbody>
          {monthly.map((m) => (
            <tr key={m.key}>
              <th scope="row">{m.name}</th>
              <td>{m.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function lastDay(weeks: (Day | null)[][]) {
  for (let w = weeks.length - 1; w >= 0; w--) {
    for (let d = 6; d >= 0; d--) if (weeks[w][d]) return { w, d };
  }
  return { w: 0, d: 0 };
}

function monthTotals(weeks: (Day | null)[][]) {
  const totals = new Map<string, number>();
  for (const week of weeks) {
    for (const day of week) {
      if (day) totals.set(day.date.slice(0, 7), (totals.get(day.date.slice(0, 7)) ?? 0) + day.count);
    }
  }
  return [...totals.entries()].map(([key, count]) => ({
    key,
    name: `${MONTHS_LONG[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`,
    count,
  }));
}
