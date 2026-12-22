import { withRetries } from "./site.js";
import type { InternalTrack } from "./types.js";

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Still pending or processing at the deadline; `track` is the last state seen. */
export class ProcessingTimeout extends Error {
  constructor(readonly track: InternalTrack) {
    super("Processing took more than 10 minutes");
    this.name = "ProcessingTimeout";
  }
}

/** The track was deleted while we waited. */
export class TrackGone extends Error {
  constructor() {
    super("Track not found");
    this.name = "TrackGone";
  }
}

/**
 * Polls until the track is ready or failed. Each poll is retried like an upload,
 * so one site hiccup does not end the wait. A row still pending/processing at
 * the timeout (an interrupted one included) throws ProcessingTimeout.
 */
export async function waitForProcessing(
  site: { getTrack(id: string): Promise<InternalTrack | null> },
  id: string,
  { intervalMs = 2000, timeoutMs = 600_000, sleep = defaultSleep, now = Date.now }: {
    intervalMs?: number;
    timeoutMs?: number;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
  } = {},
): Promise<InternalTrack> {
  const deadline = now() + timeoutMs;
  for (;;) {
    const track = await withRetries(() => site.getTrack(id), undefined, sleep);
    if (!track) throw new TrackGone();
    if (track.processing === "ready" || track.processing === "failed") return track;
    if (now() >= deadline) throw new ProcessingTimeout(track);
    await sleep(intervalMs);
  }
}
