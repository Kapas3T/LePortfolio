import type { InternalTrack } from "./types.js";

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Polls until the track is ready or failed. A row still pending/processing at the timeout (an interrupted one included) throws. */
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
    const track = await site.getTrack(id);
    if (!track) throw new Error("Track not found");
    if (track.processing === "ready" || track.processing === "failed") return track;
    if (now() >= deadline) throw new Error("Processing took more than 10 minutes");
    await sleep(intervalMs);
  }
}
