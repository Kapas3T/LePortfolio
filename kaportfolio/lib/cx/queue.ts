import { processTrack } from "./process";
import { tracksToProcess } from "./tracks";

// One processing job at a time for the whole server. The chain lives on globalThis so that
// every bundle (routes, instrumentation) and every dev reload shares the same one.
const g = globalThis as unknown as { __cxQueue?: { tail: Promise<void> } };
const queue = () => (g.__cxQueue ??= { tail: Promise.resolve() });

export function enqueueProcessing(id: string): void {
  const q = queue();
  q.tail = q.tail
    .then(() => processTrack(id))
    .catch((e) => console.error(`cx: processing ${id} failed`, e));
}

/** At startup: tracks left pending, or cut off mid-processing by a restart, go back in the queue. */
export async function resumeProcessing(): Promise<void> {
  for (const id of await tracksToProcess()) enqueueProcessing(id);
}

/** Resolves once the queue is empty, jobs added while waiting included. */
export async function whenIdle(): Promise<void> {
  const q = queue();
  let tail: Promise<void>;
  do {
    tail = q.tail;
    await tail;
  } while (tail !== q.tail);
}
