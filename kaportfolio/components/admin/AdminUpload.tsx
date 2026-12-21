"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { ADMIN_UPLOAD_MAX_BYTES, ADMIN_UPLOAD_TOO_LARGE } from "@/lib/cx/upload-limits";

export const AUDIO_ACCEPT = "audio/*,.wav,.aif,.aiff,.flac,.mp3,.m4a,.aac,.ogg,.opus";

type Sent = { ok: true } | { ok: false; message: string };

/** Why a file can't be sent from here, or null. Checked before uploading, with the server's words. */
export function refuseFile(file: File): string | null {
  return file.size > ADMIN_UPLOAD_MAX_BYTES ? ADMIN_UPLOAD_TOO_LARGE : null;
}

/**
 * Sends a file as the raw body of a POST (XHR, for its upload progress), its name in the encoded x-filename header.
 * `onProgress` gets the share sent, 0 to 1. An abort resolves with an empty message: nothing to tell.
 */
export function sendFile(url: string, file: File, onProgress: (share: number) => void, signal: AbortSignal): Promise<Sent> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("x-filename", encodeURIComponent(file.name));
    if (file.type) xhr.setRequestHeader("x-mime", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300 ? { ok: true } : { ok: false, message: failure(xhr) });
    xhr.onerror = () => resolve({ ok: false, message: "The upload stopped. Check the connection and try again." });
    xhr.onabort = () => resolve({ ok: false, message: "" });
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

function failure(xhr: XMLHttpRequest): string {
  if (xhr.status === 401) return "Your session has ended. Log in again.";
  if (xhr.status === 413) return ADMIN_UPLOAD_TOO_LARGE; // ours, or Cloudflare's own page
  try {
    const body: unknown = JSON.parse(xhr.responseText);
    if (body && typeof body === "object" && "message" in body && typeof body.message === "string") return body.message;
  } catch {
    // Not one of our answers.
  }
  return "The upload failed. Try again.";
}

/** A thin line filled by a scaleX (transform only), read out as a progress bar. The percent shown beside it is for the eyes. */
export function ProgressBar({ share, label, className = "" }: { share: number; label: string; className?: string }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      className={`block h-[2px] overflow-hidden rounded-full bg-paper/12 ${className}`}
    >
      <span className="admin-progress block h-full bg-signal-night" style={{ transform: `scaleX(${share})` }} />
    </span>
  );
}

const hasFiles = (e: globalThis.DragEvent | DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;

/**
 * A new sound: drop it on the zone or choose it. The file goes up with its progress shown (and can be cancelled),
 * then the list refreshes and shows it processing. Files over 100 MB are refused before anything is sent.
 */
export default function AdminUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [over, setOver] = useState(false);
  const [upload, setUpload] = useState<{ name: string; share: number } | null>(null);
  const [message, setMessage] = useState("");

  // A file dropped beside the zone would open in the tab, and leave the admin.
  useEffect(() => {
    const keep = (e: globalThis.DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    window.addEventListener("dragover", keep);
    window.addEventListener("drop", keep);
    return () => {
      window.removeEventListener("dragover", keep);
      window.removeEventListener("drop", keep);
      abort.current?.abort();
    };
  }, []);

  const start = async (files: FileList | null) => {
    if (!files?.length || upload) return;
    if (files.length > 1) return setMessage("One file at a time.");
    const file = files[0];
    const refused = refuseFile(file);
    if (refused) return setMessage(refused);
    const controller = new AbortController();
    abort.current = controller;
    setMessage("");
    setUpload({ name: file.name, share: 0 });
    const sent = await sendFile("/api/admin/tracks", file, (share) => setUpload({ name: file.name, share }), controller.signal);
    abort.current = null;
    setUpload(null);
    if (sent.ok) {
      setMessage(`${file.name} is up. It's processing now.`);
      router.refresh();
    } else {
      setMessage(sent.message);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    void start(e.dataTransfer.files);
  };

  const percent = upload ? Math.round(upload.share * 100) : 0;

  return (
    <section aria-labelledby="admin-upload" className="mt-10 md:mt-14">
      <h2 id="admin-upload" className="sr-only">
        Upload a sound
      </h2>
      <div
        data-over={over || undefined}
        onDragEnter={(e) => hasFiles(e) && setOver(true)}
        onDragOver={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = upload ? "none" : "copy";
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={onDrop}
        className="admin-drop relative rounded-xl border border-dashed border-paper/25 px-5 py-6 md:px-7 md:py-7"
      >
        {/* Lit while a file is held over the zone: a fade, so nothing is repainted. */}
        <span aria-hidden className="admin-drop-glow pointer-events-none absolute -inset-px rounded-xl border border-signal-night bg-signal-night/[0.07]" />

        <div className="relative flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="min-w-0 font-semibold wdth-112 [overflow-wrap:anywhere]">
            {upload ? (
              <>
                <span className="text-dim-night">Uploading </span>
                {upload.name}
              </>
            ) : over ? (
              "Drop to upload"
            ) : (
              "Drop a sound here, or"
            )}
          </p>
          {upload && (
            <span aria-hidden className="text-dim-night tabular-nums">
              {percent}%
            </span>
          )}
          {/* One button for both states, so the keyboard focus stays on it when the upload starts. */}
          <button
            type="button"
            onClick={() => (upload ? abort.current?.abort() : input.current?.click())}
            className={`font-semibold wdth-112 ${upload ? "ml-auto text-dim-night transition-colors hover:text-paper" : "sweep-link pb-0.5 text-signal-night"} ${over && !upload ? "opacity-0" : ""}`}
          >
            {upload ? "Cancel" : "choose a file"}
          </button>
          <input
            ref={input}
            type="file"
            accept={AUDIO_ACCEPT}
            hidden
            onChange={(e) => {
              void start(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {/* The bar takes the hint's line, so the zone keeps its height. */}
        {upload ? (
          <div className="relative mt-1.5 flex h-[1.3125rem] items-center">
            <ProgressBar share={upload.share} label={`Uploading ${upload.name}`} className="w-full" />
          </div>
        ) : (
          <p className="relative mt-1.5 text-[0.875rem] text-dim-night">
            WAV, AIFF, FLAC, MP3, M4A, AAC, OGG or Opus, up to 100 MB. Bigger files go through Discord.
          </p>
        )}

        {/* Always in the page, so screen readers hear what arrives in it. */}
        <p aria-live="polite" className={`relative text-[0.875rem] ${message ? "mt-3" : ""}`}>
          {message}
        </p>
      </div>
    </section>
  );
}
