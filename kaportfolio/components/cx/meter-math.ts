import { downsample } from "@/lib/cx/peaks";

// The meter's arithmetic, kept apart from React: the page's meter and the preview images (lib/cx/card-image.tsx) share it.

/** The lowest bar, so a silent stretch still shows a sliver instead of a hole. */
export const BAR_FLOOR = 0.06;

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

/** One height per bar, 0.06 to 1: the loudest peak of each slice of the track. */
export function barHeights(peaks: number[], bars: number): number[] {
  return downsample(peaks, bars).map((h) => (Number.isFinite(h) ? clamp(h, BAR_FLOOR, 1) : BAR_FLOOR));
}

/** The time under a pointer x pixels from the meter's left edge, inside the track. */
export function timeAtX(x: number, width: number, duration: number): number {
  if (!(width > 0) || !(duration > 0) || !Number.isFinite(x)) return 0;
  return clamp((x / width) * duration, 0, duration);
}

/** How far (in % of its width) the lit layer sits to the left: -100 hides it, 0 shows it all. */
export function litOffset(progress: number): number {
  const p = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
  return (p - 1) * 100;
}
