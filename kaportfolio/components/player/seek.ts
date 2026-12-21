/**
 * Where a seek lands: clamped to the track (to its start only while the end is unknown),
 * or null for a time that is not a finite number, which the element would throw on.
 */
export function seekTarget(seconds: number, end: number): number | null {
  if (!Number.isFinite(seconds)) return null;
  const t = Math.max(0, seconds);
  return Number.isFinite(end) && end > 0 ? Math.min(t, end) : t;
}
