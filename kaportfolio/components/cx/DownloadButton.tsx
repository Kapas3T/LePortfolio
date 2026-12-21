"use client";

import { useRef, useState } from "react";
import type { PublicTrack } from "@/lib/cx/types";
import CodeDialog, { type CodeDialogHandle } from "./CodeDialog";

/** How long "Starting…" stays after the link is handed to the browser. */
const STARTED_MS = 1600;

/**
 * The download pill under the meter. Stream-only tracks have none; open ones ask the server for a one-minute link and
 * hand it to the browser (the file comes as an attachment, so the page stays); code ones open the code dialog first.
 */
export default function DownloadButton({ track }: { track: PublicTrack }) {
  const dialog = useRef<CodeDialogHandle>(null);
  const [status, setStatus] = useState<"idle" | "busy" | "started" | "failed">("idle");

  if (track.downloadMode === "stream_only") return null;
  const code = track.downloadMode === "code";

  const download = async () => {
    if (code) {
      dialog.current?.open();
      return;
    }
    if (status === "busy") return;
    setStatus("busy");
    try {
      const response = await fetch(`/api/cx/${track.id}/download`, { method: "POST" });
      const body: { url?: string } = await response.json().catch(() => ({}));
      if (!response.ok || !body.url) throw new Error(String(response.status));
      window.location.assign(body.url);
      setStatus("started");
      window.setTimeout(() => setStatus("idle"), STARTED_MS);
    } catch {
      setStatus("failed");
    }
  };

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {status === "failed" ? "Couldn't start the download." : ""}
      </p>
      <button
        type="button"
        onClick={download}
        aria-haspopup={code ? "dialog" : undefined}
        aria-busy={status === "busy" || undefined}
        data-status={status}
        className="cx-download inline-flex shrink-0 items-center gap-2 rounded-full border-[1.5px] border-paper/28 px-4 py-2 text-[0.9375rem] font-semibold whitespace-nowrap wdth-112 hover:border-paper hover:bg-paper/[0.06]"
      >
        {code ? <LockIcon /> : <ArrowIcon />}
        {status === "started" ? "Starting…" : status === "failed" ? "Try again" : "Download"}
        {code && <span className="sr-only"> (asks for a code)</span>}
      </button>
      {code && <CodeDialog ref={dialog} trackId={track.id} title={track.title} />}
    </>
  );
}

/** The shackle lifts a little on hover (globals.css). */
function LockIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="size-4">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path className="cx-shackle" d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** The arrow dips on hover and keeps dipping while the link is fetched. */
function ArrowIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-4">
      <path className="cx-arrow" d="M12 4v11m0 0-4-4m4 4 4-4" />
      <path d="M5 20h14" />
    </svg>
  );
}
