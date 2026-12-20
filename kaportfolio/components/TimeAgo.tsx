"use client";

import { useSyncExternalStore } from "react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];
const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

// A clock that ticks once a minute; on the server (and while hydrating) there is no "now".
const subscribe = (tick: () => void) => {
  const id = window.setInterval(tick, 60_000);
  return () => window.clearInterval(id);
};
const getMinute = () => Math.floor(Date.now() / 60_000);
const getServerMinute = () => null;

/** "3 days ago" in the browser; a plain date in the server HTML so both renders agree. */
export default function TimeAgo({ iso }: { iso: string }) {
  const minute = useSyncExternalStore(subscribe, getMinute, getServerMinute);
  const absolute = `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

  let text = absolute;
  if (minute !== null) {
    const seconds = (minute * 60_000 - Date.parse(iso)) / 1000;
    const unit = UNITS.find(([, size]) => Math.abs(seconds) >= size);
    text = unit ? rtf.format(-Math.floor(seconds / unit[1]), unit[0]) : "just now";
  }

  return (
    <time dateTime={iso} title={absolute}>
      {text}
    </time>
  );
}
