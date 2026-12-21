import { listeningSeconds } from "./speed";

export const COUNT_AFTER_S = 30;

export type PlayProgress = {
  /** Listening seconds of this track so far (track time played, at its rate). */
  listened: number;
  /** This track's play was already counted in this tab. */
  counted: boolean;
  /** The track has just ended. */
  ended: boolean;
  trackSeconds: number;
  rate: number;
};

/**
 * A play counts after 30 s of listening, or at the end of a track that lasts less than that
 * at its speed; once. Skipping to the end of a long track is not a play.
 */
export function countsAsPlay({ listened, counted, ended, trackSeconds, rate }: PlayProgress): boolean {
  if (counted) return false;
  if (listened >= COUNT_AFTER_S) return true;
  return ended && listeningSeconds(trackSeconds, rate) < COUNT_AFTER_S;
}
