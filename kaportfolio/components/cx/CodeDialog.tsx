"use client";

import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { getLenis } from "@/components/SmoothScroll";

export type CodeDialogHandle = { open(): void };

const DIGITS = 4;
const EMPTY = Array<string>(DIGITS).fill("");
/** How long the check mark shows before the dialog closes, once the download has started. */
const DONE_MS = 1100;
const CLOSE_MS = 220;
const LOCK_MS = 900_000;

type State = "idle" | "checking" | "wrong" | "done";

const triesLeft = (n: number) => `${n} ${n === 1 ? "try" : "tries"} left`;
const lockedFor = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return `Too many tries. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
};
const clampIndex = (i: number) => Math.min(DIGITS - 1, Math.max(0, i));
// The clock, read in event handlers only.
const deadline = (ms: number) => Date.now() + ms;
const msUntil = (until: number) => until - Date.now();

/**
 * The code check before a download: four one-digit boxes in a modal dialog, opened with ref.open(). Typing moves on,
 * Backspace moves back, pasting four digits (or a phone's one-time-code autofill) fills them all, and the fourth digit
 * sends the code. A wrong code shakes the boxes and says how many tries are left; a lock disables them; the right one
 * draws a check mark, starts the download and closes.
 */
export default function CodeDialog({ ref, trackId, title }: { ref: Ref<CodeDialogHandle>; trackId: string; title: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const timers = useRef<number[]>([]);
  // The code check in flight. Opening or closing the dialog aborts it, so a late answer can't download or reach a
  // reopened dialog.
  const check = useRef<AbortController | null>(null);
  const [digits, setDigits] = useState<string[]>(EMPTY);
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");
  // Until when the server refuses this visitor: reopening the dialog before then stays locked.
  const [lockedUntil, setLockedUntil] = useState(0);
  // Bumped by each opening, so the focus is placed once the boxes are rendered (enabled again after a lock ran out).
  const [opened, setOpened] = useState(0);
  const headingId = useId();
  const locked = lockedUntil > 0;
  const busy = state === "checking" || state === "done";

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current.length = 0;
  };
  const abandonCheck = () => {
    check.current?.abort();
    check.current = null;
  };
  // Synchronous, so fast typing (or a paste) never lands in the box it just left.
  const focusDigit = (i: number) => inputs.current[clampIndex(i)]?.focus();

  useImperativeHandle(ref, () => ({
    open() {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      clearTimers();
      abandonCheck();
      delete dialog.dataset.state;
      const left = msUntil(lockedUntil);
      const stillLocked = left > 0;
      if (!stillLocked) setLockedUntil(0);
      setDigits(EMPTY);
      setState("idle");
      setMessage(stillLocked ? lockedFor(left) : "");
      setOpened((n) => n + 1);
      dialog.showModal();
      getLenis()?.stop();
    },
  }));

  // On opening, and when a lock disables the boxes: the first box, or Close while locked.
  useEffect(() => {
    if (opened) (lockedUntil > 0 ? closeRef.current : inputs.current[0])?.focus();
  }, [opened, lockedUntil]);

  // Unmounted while open (it is modal, so only the track changing under it can do that): the scroll comes back.
  useEffect(() => {
    const dialog = dialogRef.current;
    const pending = timers.current;
    return () => {
      pending.forEach((id) => window.clearTimeout(id));
      check.current?.abort();
      if (dialog?.open) getLenis()?.start();
    };
  }, []);

  // Plays the exit, then closes; the close event does the rest. A check still in flight is dropped at once.
  const close = () => {
    const dialog = dialogRef.current;
    if (!dialog?.open || dialog.dataset.state === "closing") return;
    abandonCheck();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dialog.close();
      return;
    }
    dialog.dataset.state = "closing";
    later(() => dialog.close(), CLOSE_MS);
  };

  // The boxes empty and the focus goes back to the first one; a wrong code also shakes them (data-state="wrong").
  const reset = (next: State, text: string) => {
    setState(next);
    setMessage(text);
    setDigits(EMPTY);
    focusDigit(0);
  };

  const submit = async (code: string) => {
    setState("checking");
    abandonCheck();
    const controller = new AbortController();
    check.current = controller;
    let response: Response;
    let body: { url?: string; remaining?: number; retryAfterMs?: number };
    try {
      response = await fetch(`/api/cx/${trackId}/download`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
        signal: controller.signal,
      });
      body = await response.json().catch(() => ({}));
    } catch {
      if (!controller.signal.aborted) reset("idle", "No connection. Try again.");
      return;
    }
    // Closed (or reopened) while the code was being checked: the answer is for a dialog that is gone.
    if (controller.signal.aborted) return;
    check.current = null;

    if (response.ok && body.url) {
      setState("done");
      setMessage("Right code. Your download is starting.");
      window.location.assign(body.url);
      later(close, DONE_MS);
    } else if (response.status === 401) {
      reset("wrong", triesLeft(body.remaining ?? 0));
    } else if (response.status === 429) {
      const wait = body.retryAfterMs ?? LOCK_MS;
      setLockedUntil(deadline(wait));
      reset("wrong", lockedFor(wait));
    } else {
      reset("idle", "Something went wrong. Try again.");
    }
  };

  // Writes digits from box `from` on; the fourth one sends the code.
  const fill = (from: number, typed: string) => {
    if (busy || locked) return;
    const next = [...digits];
    let at = from;
    for (const d of typed) {
      if (at >= DIGITS) break;
      next[at++] = d;
    }
    setDigits(next);
    if (next.every(Boolean)) void submit(next.join(""));
    else focusDigit(at);
  };

  // A key typed into a box replaces what it held (the box doesn't stretch to two digits, and nothing spills into the
  // next one); a non-digit changes nothing and keeps the focus. Anything else that writes the whole value at once
  // (a phone's one-time-code autofill) is spread from this box on. Pastes go through onPaste.
  const onChange = (i: number, input: InputEvent, value: string) => {
    if (input.inputType?.startsWith("delete")) {
      const next = [...digits];
      next[i] = "";
      setDigits(next);
      return;
    }
    const typed = (input.inputType === "insertText" && input.data != null ? input.data : value).replace(/\D/g, "");
    if (typed) fill(i, typed);
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[i] && i > 0 && !busy) {
      e.preventDefault();
      const next = [...digits];
      next[i - 1] = "";
      setDigits(next);
      focusDigit(i - 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      focusDigit(i + (e.key === "ArrowLeft" ? -1 : 1));
    }
  };

  // Four digits pasted fill every box, whichever one has the focus.
  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    const typed = e.clipboardData.getData("text").replace(/\D/g, "");
    e.preventDefault();
    if (typed) fill(typed.length >= DIGITS ? 0 : i, typed);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      data-lenis-prevent
      className="cx-dialog on-night m-auto w-[min(26rem,calc(100vw-2.5rem))] rounded-2xl border border-paper/12 bg-night p-0 text-paper"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClose={(e) => {
        clearTimers();
        abandonCheck();
        delete e.currentTarget.dataset.state;
        getLenis()?.start();
      }}
    >
      <div className="px-6 pt-5 pb-6 sm:px-8 sm:pt-6 sm:pb-7">
        <div className="flex items-baseline justify-between gap-4">
          <p className="min-w-0 truncate text-[0.8125rem] text-dim-night wdth-112">{title}</p>
          <button ref={closeRef} type="button" onClick={close} className="shrink-0 text-[0.9375rem] font-medium transition-colors wdth-112 hover:text-signal-night">
            Close
          </button>
        </div>
        <h2 id={headingId} className="mt-6 text-[1.75rem] leading-[1.05] font-bold tracking-[-0.015em] wdth-118">
          Enter the code
        </h2>
        <p className="mt-2 text-[0.9375rem] text-dim-night">Four digits, from kapas. The download starts right after.</p>

        <div className="relative mt-7">
          <div className="cx-digits flex gap-3" data-state={state} aria-busy={state === "checking" || undefined}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputs.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                aria-label={`Digit ${i + 1}`}
                value={d}
                disabled={locked}
                readOnly={busy}
                data-filled={d ? "" : undefined}
                onChange={(e) => onChange(i, e.nativeEvent as InputEvent, e.target.value)}
                onKeyDown={(e) => onKeyDown(i, e)}
                onPaste={(e) => onPaste(i, e)}
                onFocus={(e) => e.target.select()}
                className="cx-digit h-[4.25rem] w-full min-w-0 rounded-xl border border-paper/20 bg-paper/[0.04] text-center text-[2rem] font-semibold text-paper tabular-nums caret-signal-night outline-none focus:border-signal-night focus:ring-1 focus:ring-signal-night disabled:opacity-40 data-filled:not-focus:border-paper/55"
              />
            ))}
          </div>
          {state === "done" && <Check />}
        </div>

        <p aria-live="polite" className={`mt-4 min-h-[1.55em] text-[0.9375rem] ${state === "done" ? "text-signal-night" : "text-dim-night"}`}>
          {message}
        </p>
      </div>
    </dialog>
  );
}

/** A disc that pops in, and a check drawn by two strokes growing one after the other: transforms only. */
function Check() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      <span className="cx-check grid size-[4.25rem] place-items-center rounded-full bg-signal-night">
        <span className="relative -mt-1.5 block h-[1.55rem] w-[0.8rem] rotate-45">
          <span className="cx-check-short absolute bottom-0 left-0 h-[3px] w-full rounded-full bg-night" />
          <span className="cx-check-long absolute right-0 bottom-0 h-full w-[3px] rounded-full bg-night" />
        </span>
      </span>
    </div>
  );
}
