"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type FormEvent,
  type InputHTMLAttributes,
  type Ref,
} from "react";
import {
  publishTrack,
  removeTrack,
  setDownloadCode,
  setDownloadMode,
  unpublishTrack,
  updateTrackInfo,
  type ActionResult,
  type TrackInfoFields,
} from "@/app/admin/actions";
import { usePlayer } from "@/components/player/PlayerProvider";
import { formatDuration } from "@/lib/cx/text";
import type { DownloadMode, InternalTrack, PublicTrack } from "@/lib/cx/types";
import { AUDIO_ACCEPT, ProgressBar, refuseFile, sendFile } from "./AdminUpload";

/** A track as the admin sees it, and what the player needs to play it (null until a version is live). */
export type AdminTrack = { info: InternalTrack; playable: PublicTrack | null };

const POLL_MS = 2000;
const COPIED_MS = 2000;

const MODES: { value: DownloadMode; label: string }[] = [
  { value: "stream_only", label: "Stream only" },
  { value: "code", label: "With code" },
  { value: "open", label: "Free download" },
];

// Phones: play, the title, the state. From 768 px, plays and downloads get their columns.
const GRID =
  "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-start gap-x-4 md:grid-cols-[2.25rem_minmax(0,1fr)_12rem_4rem_6rem] lg:gap-x-6";
const LINK_BUTTON = "py-1 font-medium text-dim-night transition-colors duration-300 wdth-112 hover:text-paper disabled:pointer-events-none disabled:opacity-45";
const PILL =
  "admin-pill rounded-full border-[1.5px] px-3.5 py-1 font-semibold whitespace-nowrap wdth-112 admin-press disabled:pointer-events-none disabled:opacity-35";
// 16 px on phones: iOS zooms into a smaller field when it gets the focus.
const FIELD =
  "admin-field min-w-0 border border-paper/20 max-md:text-[1rem] bg-paper/[0.04] text-paper outline-none placeholder:text-dim-night focus:border-signal-night focus:ring-1 focus:ring-signal-night";

/** A file queued or going through processing now. An interrupted one waits for the server to restart: no polling for it. */
export const isBeingProcessed = (t: InternalTrack) =>
  (t.processing === "pending" && !t.processingError) || t.processing === "processing";

/** What processing is doing, in the admin's words; nothing once the file is ready. A new file for a live track says so. */
function processingLabel(t: InternalTrack): string | null {
  const replacing = t.liveVersion != null && t.version !== t.liveVersion;
  switch (t.processing) {
    case "ready":
      return null;
    case "pending": // with an error: stopped for a reason that isn't the file's, it starts again with the server
      return t.processingError ? "Interrupted — will retry" : replacing ? "New file queued" : "Queued";
    case "processing":
      return replacing ? "Processing new file" : "Processing";
    case "failed":
      return replacing ? "New file failed" : "Failed";
  }
}

/**
 * Every track, newest first, drafts included: what it is, its state, its counters, and what can be done to it. While a
 * file is waiting for or going through processing, the page refreshes every 2 s, and stops once none is (an
 * interrupted file only starts again with the server).
 */
export default function AdminTrackList({ tracks }: { tracks: AdminTrack[] }) {
  const router = useRouter();
  const working = tracks.some((t) => isBeingProcessed(t.info));

  useEffect(() => {
    if (!working) return;
    const id = window.setInterval(() => {
      if (!document.hidden) router.refresh();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [working, router]);

  if (tracks.length === 0) {
    return (
      <p className="cx-rise mt-14 text-[clamp(1.125rem,1.6vw,1.5rem)] text-dim-night wdth-112 [--rise:2]">
        No tracks yet. Drop one above, or send it to the bot on Discord.
      </p>
    );
  }

  const queue = tracks.flatMap((t) => (t.playable ? [t.playable] : []));
  return (
    <section aria-labelledby="admin-tracks" className="mt-14 md:mt-16">
      <h2 id="admin-tracks" className="sr-only">
        Tracks
      </h2>
      <div aria-hidden className={`${GRID} cx-rise pb-2 text-[0.75rem] text-dim-night wdth-112 [--rise:2] max-md:hidden`}>
        <span />
        <span>Title</span>
        <span>State</span>
        <span className="text-right">Plays</span>
        <span className="text-right">Downloads</span>
      </div>
      <ol className="border-b border-paper/12">
        {tracks.map((t, i) => (
          <Row key={t.info.id} item={t} queue={queue} index={i} />
        ))}
      </ol>
    </section>
  );
}

/**
 * Where the keyboard focus goes once a row is deleted: the next row's first button that works (else the previous
 * row's), or the page's heading when it was the last track.
 */
function focusAfterRemoving(row: HTMLLIElement | null): HTMLElement | null {
  const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
  return neighbour?.querySelector<HTMLElement>("button:not(:disabled)") ?? document.getElementById("admin-title");
}

function Row({ item, queue, index }: { item: AdminTrack; queue: PublicTrack[]; index: number }) {
  const { info: t, playable } = item;
  const { track: current } = usePlayer();
  const [pending, startTransition] = useTransition();
  // The change shows at once; the server's answer then confirms it, or puts it back with its reason.
  const [status, setStatus] = useOptimistic(t.status);
  const [mode, setMode] = useOptimistic(t.downloadMode);
  const [message, setMessage] = useState("");
  const [panel, setPanel] = useState<"edit" | "delete" | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  // The button a closing panel gives the focus back to, once it is rendered again.
  const refocus = useRef<"edit" | "delete" | null>(null);

  useEffect(() => {
    const target = refocus.current;
    if (panel !== null || !target) return;
    refocus.current = null;
    (target === "edit" ? editRef : deleteRef).current?.focus();
  }, [panel]);

  // A panel opens and closes with a clean slate: an earlier refusal doesn't linger under it.
  const openPanel = (next: "edit" | "delete") => {
    setMessage("");
    setPanel(next);
  };
  const closePanel = (focus: "edit" | "delete") => {
    refocus.current = focus;
    setMessage("");
    setPanel(null);
  };

  /**
   * Runs an action; a refusal is shown under the row. `then` runs once it worked. Changes made in a row (publish, then
   * the mode at once) are all kept: Next.js sends them to the server one after the other.
   */
  const run = (action: () => Promise<ActionResult>, { before, then }: { before?: () => void; then?: () => void } = {}) => {
    startTransition(async () => {
      before?.();
      setMessage("");
      // A session that ended makes the action redirect to the login: Next.js handles that rejection, not this row.
      const result = await action().catch((e: unknown) => {
        unstable_rethrow(e);
        return null;
      });
      if (!result) setMessage("The server didn't answer. Try again.");
      else if (!result.ok) setMessage(result.message);
      else then?.();
    });
  };

  const published = status === "published";
  const isCurrent = current?.id === t.id;
  const label = processingLabel(t);
  const length = t.durationMs != null ? formatDuration(t.durationMs / 1000) : null;
  const meta = [`/cx/${t.slug}`, t.bpm != null && `${t.bpm} BPM`, t.key, length, t.original.name].filter(Boolean).join(" · ");
  const counters = `${t.plays} ${t.plays === 1 ? "play" : "plays"} · ${t.downloads} ${t.downloads === 1 ? "download" : "downloads"}`;

  return (
    <li
      ref={rowRef}
      aria-busy={pending || undefined}
      className="admin-row border-t border-paper/12 py-5 text-[0.9375rem] md:py-6"
      style={{ "--i": Math.min(index, 12) } as CSSProperties}
    >
      <div className={GRID}>
        <PlayButton track={playable} title={t.title} queue={queue} />

        <div className="min-w-0">
          <p className={`font-semibold [overflow-wrap:anywhere] ${isCurrent ? "text-signal-night" : ""}`}>{t.title}</p>
          <p className="mt-0.5 text-[0.8125rem] text-dim-night [overflow-wrap:anywhere]">{meta}</p>
          <p className="mt-0.5 text-[0.8125rem] text-dim-night tabular-nums md:hidden">{counters}</p>
          {t.processingError && (t.processing === "failed" || t.processing === "pending") && (
            <p className={`mt-1.5 max-w-[60ch] text-[0.8125rem] ${t.processing === "failed" ? "text-paper" : "text-dim-night"}`}>
              {t.processingError}
              {t.processing === "failed" && t.liveVersion != null && " The previous file still plays."}
            </p>
          )}
        </div>

        <div className="text-right text-[0.875rem] md:text-left">
          <p key={status} className={`admin-swap font-semibold wdth-112 ${published ? "text-signal-night" : "text-dim-night"}`}>
            {published ? "Published" : "Draft"}
          </p>
          {label && (
            <p key={label} className="admin-swap mt-0.5 inline-flex items-center gap-2 text-dim-night">
              {t.processing === "processing" && <Scan />}
              {label}
            </p>
          )}
        </div>

        <p className="text-right tabular-nums max-md:hidden">
          <span className="sr-only">Plays: </span>
          {t.plays}
        </p>
        <p className="text-right tabular-nums max-md:hidden">
          <span className="sr-only">Downloads: </span>
          {t.downloads}
        </p>

        <div className="col-span-full mt-4 md:col-start-2">
          {panel === "delete" && (
            <DeleteConfirm
              title={t.title}
              pending={pending}
              onCancel={() => closePanel("delete")}
              onConfirm={() => {
                const after = focusAfterRemoving(rowRef.current);
                run(() => removeTrack(t.id), { then: () => after?.focus() });
              }}
            />
          )}
          {/* Only hidden while deleting is confirmed: an upload of a new file, or a code being typed, carries on. */}
          <div hidden={panel === "delete"} className="flex flex-wrap items-center gap-x-4 gap-y-3 text-[0.875rem] md:gap-x-5">
            <button
              type="button"
              disabled={!playable && !published}
              onClick={() =>
                run(() => (published ? unpublishTrack(t.id) : publishTrack(t.id)), {
                  before: () => setStatus(published ? "draft" : "published"),
                })
              }
              className={`${PILL} ${published ? "border-paper/28 hover:border-paper" : "border-signal-night bg-signal-night text-night"}`}
            >
              {published ? "Unpublish" : "Publish"}
            </button>

            <ModeSelect
              mode={mode}
              onChange={(next) => run(() => setDownloadMode(t.id, next), { before: () => setMode(next) })}
            />
            {mode === "code" && (
              <CodeField code={t.downloadCode} onSave={(code) => run(() => setDownloadCode(t.id, code))} />
            )}

            <span className="flex flex-wrap items-center gap-x-4 gap-y-1 md:gap-x-5">
              <button
                ref={editRef}
                type="button"
                aria-expanded={panel === "edit"}
                onClick={() => (panel === "edit" ? closePanel("edit") : openPanel("edit"))}
                className={`${LINK_BUTTON} ${panel === "edit" ? "text-paper" : ""}`}
              >
                Edit infos
              </button>
              <CopyLink url={t.publicUrl} published={published} onFail={() => setMessage(`Couldn't copy. The link is ${t.publicUrl}`)} />
              <ReplaceFile id={t.id} onFail={setMessage} />
              <button ref={deleteRef} type="button" onClick={() => openPanel("delete")} className={LINK_BUTTON}>
                Delete
              </button>
            </span>
          </div>

          {panel === "edit" && (
            <InfoForm
              track={t}
              pending={pending}
              onCancel={() => closePanel("edit")}
              onSave={(fields) => run(() => updateTrackInfo(t.id, fields), { then: () => closePanel("edit") })}
            />
          )}

          {/* Always in the page, so screen readers hear what arrives in it. */}
          <p aria-live="polite" className={`max-w-[60ch] text-[0.875rem] text-paper [overflow-wrap:anywhere] ${message ? "mt-3" : ""}`}>
            {message}
          </p>
        </div>
      </div>
    </li>
  );
}

/** Plays the track through the site's player (drafts too: the admin's session may hear them), or pauses it. */
function PlayButton({ track, title, queue }: { track: PublicTrack | null; title: string; queue: PublicTrack[] }) {
  const { track: current, playing, play, toggle } = usePlayer();
  const isCurrent = track != null && current?.id === track.id;
  const isPlaying = isCurrent && playing;
  return (
    <button
      type="button"
      disabled={!track}
      onClick={() => track && (isCurrent ? toggle() : play(track, queue))}
      aria-label={track ? `${isPlaying ? "Pause" : "Play"} ${title}` : `${title} can't play before it is processed`}
      data-playing={isPlaying || undefined}
      className={`admin-pill player-play relative -mt-1 grid size-9 place-items-center rounded-full border-[1.5px] disabled:opacity-30 ${
        isCurrent ? "border-signal-night bg-signal-night text-night" : "border-paper/25 hover:border-paper"
      }`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="player-icon player-icon-play col-start-1 row-start-1 size-3.5 translate-x-px">
        <path d="M7 5v14l12-7z" fill="currentColor" />
      </svg>
      <svg aria-hidden viewBox="0 0 24 24" className="player-icon player-icon-pause col-start-1 row-start-1 size-3.5">
        <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
      </svg>
    </button>
  );
}

/** A short line running through a track while the file is processed: a translation only. */
function Scan() {
  return (
    <span aria-hidden className="admin-scan relative block h-[2px] w-6 overflow-hidden rounded-full bg-paper/15">
      <span className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-signal-night" />
    </span>
  );
}

function ModeSelect({ mode, onChange }: { mode: DownloadMode; onChange(mode: DownloadMode): void }) {
  const id = useId();
  return (
    <span className="inline-flex items-center gap-2">
      <label htmlFor={id} className="text-dim-night">
        Download
      </label>
      <span className="relative inline-flex">
        <select
          id={id}
          value={mode}
          onChange={(e) => onChange(e.target.value as DownloadMode)}
          className="admin-pill appearance-none rounded-full border-[1.5px] border-paper/28 bg-transparent py-1 pr-8 pl-3.5 font-semibold wdth-112 transition-colors duration-300 hover:border-paper"
        >
          {MODES.map((m) => (
            <option key={m.value} value={m.value} className="bg-night text-paper">
              {m.label}
            </option>
          ))}
        </select>
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none absolute top-1/2 right-3 size-3 -translate-y-1/2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </span>
    </span>
  );
}

/** The 4-digit code of code mode. Save appears once it changes; Escape puts the saved code back. */
function CodeField({ code, onSave }: { code: string | null; onSave(code: string): void }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(code ?? "");
  // A new code from the server (saved, or made for code mode) replaces the field's text, without a remount that
  // would drop the keyboard focus.
  const [shown, setShown] = useState(code);
  if (code !== shown) {
    setShown(code);
    setValue(code ?? "");
  }
  const changed = value !== "" && value !== (code ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!changed) return;
    inputRef.current?.focus(); // Save goes away once the code is saved: the focus waits in the field
    onSave(value);
  };
  return (
    <form onSubmit={submit} className="inline-flex items-center gap-2">
      <label htmlFor={id} className="text-dim-night">
        Code
      </label>
      <input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Escape") setValue(code ?? "");
        }}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        maxLength={4}
        className={`${FIELD} w-[4.75rem] rounded-full px-2 py-1 text-center font-semibold tracking-[0.18em] tabular-nums`}
      />
      {changed && (
        <button type="submit" className={`${PILL} admin-swap border-paper/28 hover:border-paper`}>
          Save
        </button>
      )}
    </form>
  );
}

/**
 * Copies the public link; "Copied" flips in for 2 s. The two labels share one cell, so nothing beside them moves.
 * A draft has no public page yet: the button waits for the publication.
 */
function CopyLink({ url, published, onFail }: { url: string; published: boolean; onFail(): void }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  const hintId = useId();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      onFail();
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
  };

  if (!published) {
    return (
      <span className="inline-flex items-baseline gap-2">
        <button type="button" disabled aria-describedby={hintId} className={LINK_BUTTON}>
          Copy link
        </button>
        <span id={hintId} className="text-[0.8125rem] text-dim-night">
          Publish first
        </span>
      </span>
    );
  }
  return (
    <>
      <button type="button" onClick={copy} className={`${LINK_BUTTON} ${copied ? "text-signal-night hover:text-signal-night" : ""}`}>
        <span className="admin-flip grid" data-flipped={copied || undefined}>
          <span aria-hidden={copied} className="col-start-1 row-start-1">
            Copy link
          </span>
          <span aria-hidden={!copied} className="col-start-1 row-start-1">
            Copied
          </span>
        </span>
      </button>
      {/* Beside the button, so its name stays "Copy link" or "Copied". */}
      <span aria-live="polite" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
    </>
  );
}

/** A new file for the track. While it goes up, the same button cancels it (so it keeps the focus). */
function ReplaceFile({ id, onFail }: { id: string; onFail(message: string): void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [share, setShare] = useState<number | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const start = async (file: File | undefined) => {
    if (!file || abort.current) return;
    const refused = refuseFile(file);
    if (refused) return onFail(refused);
    const controller = new AbortController();
    abort.current = controller;
    onFail("");
    setShare(0);
    const sent = await sendFile(`/api/admin/tracks/${id}/version`, file, setShare, controller.signal);
    abort.current = null;
    setShare(null);
    if (sent.ok) router.refresh();
    else onFail(sent.message);
  };

  return (
    <span className="inline-flex items-center gap-3">
      {share != null && (
        <span className="inline-flex items-center gap-2 text-dim-night tabular-nums">
          <ProgressBar share={share} label="Uploading the new file" className="w-12" />
          <span aria-hidden>{Math.round(share * 100)}%</span>
        </span>
      )}
      <button type="button" onClick={() => (abort.current ? abort.current.abort() : input.current?.click())} className={LINK_BUTTON}>
        {share != null ? "Cancel upload" : "Replace file"}
      </button>
      <input
        ref={input}
        type="file"
        accept={AUDIO_ACCEPT}
        hidden
        onChange={(e) => {
          void start(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </span>
  );
}

/** Deleting asks once more, in words that leave no doubt. Cancel has the focus; Escape cancels too. */
function DeleteConfirm({ title, pending, onCancel, onConfirm }: { title: string; pending: boolean; onCancel(): void; onConfirm(): void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={`Delete ${title}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      className="admin-panel flex flex-wrap items-center gap-x-5 gap-y-3 text-[0.875rem]"
    >
      <p className="font-medium">
        This removes <span className="[overflow-wrap:anywhere]">“{title}”</span> and its files. It can&apos;t be undone.
      </p>
      <span className="inline-flex items-center gap-3">
        <button ref={cancelRef} type="button" onClick={onCancel} className={`${PILL} border-paper/28 hover:border-paper`}>
          Cancel
        </button>
        <button type="button" onClick={() => pending || onConfirm()} aria-busy={pending || undefined} className={`${PILL} border-paper bg-paper text-night`}>
          {pending ? "Deleting…" : "Delete for good"}
        </button>
      </span>
    </div>
  );
}

/** Title, BPM, key and release links. The server checks them and says what is wrong; Escape or Cancel closes it. */
function InfoForm({
  track,
  pending,
  onCancel,
  onSave,
}: {
  track: InternalTrack;
  pending: boolean;
  onCancel(): void;
  onSave(fields: TrackInfoFields): void;
}) {
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => titleRef.current?.focus(), []);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (name: keyof TrackInfoFields) => String(data.get(name) ?? "");
    onSave({ title: field("title"), bpm: field("bpm"), key: field("key"), spotifyUrl: field("spotifyUrl"), soundcloudUrl: field("soundcloudUrl") });
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      aria-label={`Infos of ${track.title}`}
      className="admin-panel mt-5 grid max-w-[52rem] grid-cols-2 gap-x-4 gap-y-4 rounded-xl border border-paper/12 p-4 text-[0.9375rem] md:grid-cols-6 md:p-5"
    >
      <Field ref={titleRef} label="Title" name="title" defaultValue={track.title} className="col-span-2 md:col-span-4" />
      <Field label="BPM" name="bpm" defaultValue={track.bpm ?? ""} inputMode="numeric" placeholder="140" className="md:col-span-1" />
      <Field label="Key" name="key" defaultValue={track.key ?? ""} placeholder="Fm" className="md:col-span-1" />
      <Field
        label="Spotify link"
        name="spotifyUrl"
        defaultValue={track.spotifyUrl ?? ""}
        inputMode="url"
        placeholder="https://open.spotify.com/…"
        className="col-span-2 md:col-span-3"
      />
      <Field
        label="SoundCloud link"
        name="soundcloudUrl"
        defaultValue={track.soundcloudUrl ?? ""}
        inputMode="url"
        placeholder="https://soundcloud.com/…"
        className="col-span-2 md:col-span-3"
      />
      <div className="col-span-full flex items-center gap-3 text-[0.875rem]">
        <button type="submit" aria-busy={pending || undefined} className={`${PILL} border-signal-night bg-signal-night text-night`}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onCancel} className={`${PILL} border-paper/28 hover:border-paper`}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  className = "",
  ref,
  ...input
}: { label: string; className?: string; ref?: Ref<HTMLInputElement> } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <span className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[0.8125rem] text-dim-night wdth-112">
        {label}
      </label>
      <input ref={ref} id={id} type="text" autoComplete="off" spellCheck={false} className={`${FIELD} w-full rounded-lg px-3 py-2`} {...input} />
    </span>
  );
}
