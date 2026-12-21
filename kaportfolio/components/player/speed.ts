export type SpeedId = "super-slowed" | "slowed" | "normal" | "sped-up";

/** The four versions of every sound. The pitch follows the speed, as in the niche's slowed and sped-up edits. */
export const SPEEDS: readonly { id: SpeedId; label: string; rate: number }[] = [
  { id: "super-slowed", label: "Super slowed", rate: 0.7 },
  { id: "slowed", label: "Slowed", rate: 0.85 },
  { id: "normal", label: "Normal", rate: 1 },
  { id: "sped-up", label: "Sped up", rate: 1.25 },
];

/** Where the choice is kept, in localStorage: it applies to every sound. */
export const SPEED_KEY = "cx-speed";

export function rateOf(id: SpeedId): number {
  return SPEEDS.find((s) => s.id === id)?.rate ?? 1;
}

/** How long a stretch of the track lasts at this rate: 3:42 slowed (0.85) takes 4:21. */
export function listeningSeconds(trackSeconds: number, rate: number): number {
  return trackSeconds / rate;
}

export function loadSpeed(storage: Pick<Storage, "getItem">): SpeedId {
  const saved = storage.getItem(SPEED_KEY);
  return SPEEDS.find((s) => s.id === saved)?.id ?? "normal";
}

/**
 * Sets the rate with the pitch following it. defaultPlaybackRate too, so the rate survives
 * a new source (loading resets playbackRate to it); the caller applies it again after each one.
 */
export function applyRate(audio: HTMLMediaElement, rate: number): void {
  audio.playbackRate = rate;
  audio.defaultPlaybackRate = rate;
  Object.assign(audio, { preservesPitch: false, mozPreservesPitch: false, webkitPreservesPitch: false });
}
