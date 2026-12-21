// The Discord bot keeps copies of InternalTrack and TrackPatch in bot/src/types.ts: keep them in sync.

export type DownloadMode = "stream_only" | "code" | "open";
export type TrackStatus = "draft" | "published";
export type ProcessingState = "pending" | "processing" | "ready" | "failed";
export type TrackKind = "unreleased" | "released";

export interface PublicTrack {
  id: string;
  slug: string;
  title: string;
  bpm: number | null;
  key: string | null;
  kind: TrackKind;
  spotifyUrl: string | null;
  soundcloudUrl: string | null;
  downloadMode: DownloadMode;
  durationMs: number | null;
  peaks: number[];
  hasCover: boolean;
  version: number;
  publishedAt: string | null;
}

export interface InternalTrack {
  id: string;
  slug: string;
  title: string;
  bpm: number | null;
  key: string | null;
  kind: TrackKind;
  spotifyUrl: string | null;
  soundcloudUrl: string | null;
  status: TrackStatus;
  downloadMode: DownloadMode;
  downloadCode: string | null;
  version: number;
  liveVersion: number | null;
  processing: ProcessingState;
  processingError: string | null;
  durationMs: number | null;
  original: { name: string; ext: string; size: number };
  hasCover: boolean;
  publicUrl: string;
  discordChannelId: string | null;
  discordMessageId: string | null;
  plays: number;
  downloads: number;
  createdAt: string;
  firstPublishedAt: string | null;
}

export interface TrackPatch {
  title?: string;
  /** A number, or text holding one (a form field). */
  bpm?: number | string | null;
  key?: string | null;
  spotifyUrl?: string | null;
  soundcloudUrl?: string | null;
  downloadMode?: DownloadMode;
  downloadCode?: string | null;
  status?: TrackStatus;
}
