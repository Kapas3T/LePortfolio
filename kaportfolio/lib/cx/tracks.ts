import { randomInt } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq, inArray, isNotNull, like, ne, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "@/lib/db";
import { tracks, type NewTrack, type Track } from "@/lib/db/schema";
import { env } from "@/lib/server/env";
import { TrackError } from "@/lib/server/http";
import { CX_TAG, onTrackChanged } from "./cache";
import { downsample } from "./peaks";
import { enqueueProcessing } from "./queue";
import { audioExtension, coverFile, imageExtension, originalFile, sniffImage, trackDir, versionDir, writeStream } from "./storage";
import { normalizeKey, normalizeReleaseUrl, parseBpm, slugify, titleFromFilename } from "./text";
import type { DownloadMode, InternalTrack, PublicTrack, TrackKind, TrackPatch, TrackStatus } from "./types";

// The only module that writes tracks: rows here, files through storage.ts.

const TITLE_MAX = 100;
const COVER_MAX_BYTES = 10_000_000;
const PUBLIC_PEAKS = 128;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODES: readonly DownloadMode[] = ["stream_only", "code", "open"];
const STATUSES: readonly TrackStatus[] = ["draft", "published"];

const invalid = (message: string) => new TrackError("invalid", message);
const notFound = () => new TrackError("not_found", "This track doesn't exist.");
const notAudio = () => new TrackError("not_audio", "Only audio files can be uploaded: WAV, AIFF, FLAC, MP3, M4A, AAC, OGG or Opus.");

// ---- Validation: messages are shown as is in Discord and in the admin.

const chars = (s: string) => [...s].length;

function checkTitle(title: unknown): string {
  const t = typeof title === "string" ? title.trim() : "";
  if (!t) throw invalid("Title can't be empty.");
  if (chars(t) > TITLE_MAX) throw invalid(`Title can't be longer than ${TITLE_MAX} characters.`);
  return t;
}

function checkBpm(bpm: unknown): number | null {
  if (bpm == null || bpm === "") return null;
  const n = typeof bpm === "number" || typeof bpm === "string" ? parseBpm(bpm) : null;
  if (n == null) throw invalid("BPM must be a whole number between 40 and 300.");
  return n;
}

function checkKey(key: unknown): string | null {
  if (key == null || key === "") return null;
  const k = typeof key === "string" ? normalizeKey(key) : null;
  if (!k) throw invalid("Key must look like Fm, F#m, Bb or A.");
  return k;
}

function checkLink(kind: "spotify" | "soundcloud", url: unknown): string | null {
  if (url == null || url === "") return null;
  const u = typeof url === "string" ? normalizeReleaseUrl(kind, url) : null;
  if (u) return u;
  throw invalid(kind === "spotify"
    ? "Spotify link must be an https link to open.spotify.com or spotify.link."
    : "SoundCloud link must be an https link to soundcloud.com or on.soundcloud.com.");
}

function checkCode(code: unknown): string | null {
  if (code == null || code === "") return null;
  if (typeof code !== "string" || !/^\d{4}$/.test(code)) throw invalid("Code must be exactly 4 digits.");
  return code;
}

/** "folder/late_night.wav" → "late_night.wav": only the name is kept. */
const baseName = (filename: string) => filename.split(/[\\/]/).pop() || filename;

async function uniqueSlug(title: string, exceptId?: string): Promise<string> {
  const base = slugify(title); // only [a-z0-9-]: no LIKE wildcards
  const rows = await getDb()
    .select({ slug: tracks.slug })
    .from(tracks)
    .where(and(or(eq(tracks.slug, base), like(tracks.slug, `${base}-%`)), exceptId ? ne(tracks.id, exceptId) : undefined));
  const taken = new Set(rows.map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

export function generateCode(): string {
  return String(randomInt(0, 10_000)).padStart(4, "0");
}

// ---- Reads

export async function getTrack(id: string): Promise<Track | null> {
  if (!UUID.test(id)) return null;
  const [row] = await getDb().select().from(tracks).where(eq(tracks.id, id));
  return row ?? null;
}

async function requireTrack(id: string): Promise<Track> {
  const track = await getTrack(id);
  if (!track) throw notFound();
  return track;
}

/** The newest track for a card: a retried upload whose first answer was lost may have left an older duplicate. */
export async function getTrackByDiscordMessage(messageId: string): Promise<Track | null> {
  const [row] = await getDb()
    .select()
    .from(tracks)
    .where(eq(tracks.discordMessageId, messageId))
    .orderBy(desc(tracks.createdAt))
    .limit(1);
  return row ?? null;
}

/** Every track, newest first. */
export function listTracks(): Promise<Track[]> {
  return getDb().select().from(tracks).orderBy(desc(tracks.createdAt));
}

/** Published tracks with a live version, newest publication first. */
export async function getPublishedTracks(): Promise<PublicTrack[]> {
  "use cache";
  cacheTag(CX_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
  const rows = await getDb()
    .select()
    .from(tracks)
    .where(and(eq(tracks.status, "published"), isNotNull(tracks.liveVersion)))
    .orderBy(desc(tracks.firstPublishedAt));
  return rows.map(toPublicTrack);
}

// ---- Writes

async function save(id: string, values: Partial<NewTrack>): Promise<Track> {
  const [row] = await getDb().update(tracks).set({ ...values, updatedAt: new Date() }).where(eq(tracks.id, id)).returning();
  if (!row) throw notFound();
  onTrackChanged();
  return row;
}

export async function createTrack(input: {
  body: ReadableStream<Uint8Array>;
  filename: string;
  mime?: string | null;
  title?: string | null;
  bpm?: number | null;
  key?: string | null;
  discordChannelId?: string | null;
  discordMessageId?: string | null;
  maxBytes: number;
}): Promise<Track> {
  const filename = baseName(input.filename);
  const ext = audioExtension(filename, input.mime);
  if (!ext) throw notAudio();
  const title = input.title?.trim() ? checkTitle(input.title) : [...titleFromFilename(filename)].slice(0, TITLE_MAX).join("").trim();
  const bpm = checkBpm(input.bpm);
  const key = checkKey(input.key);

  const [row] = await getDb().insert(tracks).values({
    slug: await uniqueSlug(title),
    title,
    bpm,
    key,
    originalName: filename,
    originalExt: ext,
    originalSize: 0,
    originalMime: input.mime ?? null,
    discordChannelId: input.discordChannelId ?? null,
    discordMessageId: input.discordMessageId ?? null,
  }).returning();
  try {
    const size = await writeStream(input.body, originalFile(row.id, 1, ext), input.maxBytes);
    const track = await save(row.id, { originalSize: size });
    enqueueProcessing(track.id);
    return track;
  } catch (e) {
    await Promise.all([
      getDb().delete(tracks).where(eq(tracks.id, row.id)),
      rm(trackDir(row.id), { recursive: true, force: true }),
    ]).catch((cleanup) => console.error("cx: cleaning up a failed upload", cleanup));
    throw e;
  }
}

/** A new file for an existing track. The live version keeps playing until this one is processed. */
export async function addVersion(id: string, input: {
  body: ReadableStream<Uint8Array>;
  filename: string;
  mime?: string | null;
  maxBytes: number;
}): Promise<Track> {
  const track = await requireTrack(id);
  const filename = baseName(input.filename);
  const ext = audioExtension(filename, input.mime);
  if (!ext) throw notAudio();
  const version = track.version + 1;
  try {
    const size = await writeStream(input.body, originalFile(id, version, ext), input.maxBytes);
    const updated = await save(id, {
      version,
      originalName: filename,
      originalExt: ext,
      originalSize: size,
      originalMime: input.mime ?? null,
      processing: "pending",
      processingError: null,
    });
    enqueueProcessing(id);
    return updated;
  } catch (e) {
    await rm(versionDir(id, version), { recursive: true, force: true });
    throw e;
  }
}

export async function setCover(id: string, input: {
  body: ReadableStream<Uint8Array>;
  filename: string;
  mime?: string | null;
}): Promise<Track> {
  const track = await requireTrack(id);
  const notImage = () => invalid("The cover must be a JPG, PNG or WebP image.");
  if (!imageExtension(input.filename, input.mime)) throw notImage();
  const upload = path.join(trackDir(id), "cover.upload");
  await writeStream(input.body, upload, COVER_MAX_BYTES);
  const ext = await sniffImage(upload);
  if (!ext) {
    await rm(upload, { force: true });
    throw notImage();
  }
  if (track.coverExt && track.coverExt !== ext) await rm(coverFile(id, track.coverExt), { force: true });
  await rename(upload, coverFile(id, ext));
  return save(id, { coverExt: ext });
}

export async function updateTrack(id: string, patch: TrackPatch): Promise<Track> {
  const track = await requireTrack(id);
  const values: Partial<NewTrack> = {};
  if (patch.title !== undefined) values.title = checkTitle(patch.title);
  if (patch.bpm !== undefined) values.bpm = checkBpm(patch.bpm);
  if (patch.key !== undefined) values.key = checkKey(patch.key);
  if (patch.spotifyUrl !== undefined) values.spotifyUrl = checkLink("spotify", patch.spotifyUrl);
  if (patch.soundcloudUrl !== undefined) values.soundcloudUrl = checkLink("soundcloud", patch.soundcloudUrl);
  if (patch.downloadMode !== undefined) {
    if (!MODES.includes(patch.downloadMode)) throw invalid("Download mode must be stream_only, code or open.");
    values.downloadMode = patch.downloadMode;
  }
  if (patch.downloadCode !== undefined) values.downloadCode = checkCode(patch.downloadCode);
  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status)) throw invalid("Status must be draft or published.");
    if (patch.status === "published" && track.liveVersion == null) {
      throw new TrackError("not_ready", "This track can't be published before its first version is processed.");
    }
    values.status = patch.status;
    if (patch.status === "published" && !track.firstPublishedAt) values.firstPublishedAt = new Date();
  }
  // Code mode always has a code: created once, kept when the mode changes.
  const mode = values.downloadMode ?? track.downloadMode;
  const code = values.downloadCode !== undefined ? values.downloadCode : track.downloadCode;
  if (mode === "code" && !code) values.downloadCode = generateCode();
  // The slug follows the title until the first publication, then the public link never changes.
  if (values.title !== undefined && !track.firstPublishedAt) values.slug = await uniqueSlug(values.title, id);
  return save(id, values);
}

export async function deleteTrack(id: string): Promise<void> {
  const deleted = UUID.test(id) ? await getDb().delete(tracks).where(eq(tracks.id, id)).returning({ id: tracks.id }) : [];
  if (deleted.length === 0) throw notFound();
  await rm(trackDir(id), { recursive: true, force: true });
  onTrackChanged();
}

// Counters are not part of the public list, so they don't expire its cache (a play would otherwise flush it).
export async function recordPlay(id: string): Promise<void> {
  if (UUID.test(id)) await getDb().update(tracks).set({ plays: sql`${tracks.plays} + 1` }).where(eq(tracks.id, id));
}

export async function recordDownload(id: string): Promise<void> {
  if (UUID.test(id)) await getDb().update(tracks).set({ downloads: sql`${tracks.downloads} + 1` }).where(eq(tracks.id, id));
}

// ---- Processing bookkeeping, for process.ts and queue.ts. Each write targets one version: a newer upload is left alone.

/** Ids of tracks whose latest version still waits for (or was cut off during) processing, oldest first. */
export async function tracksToProcess(): Promise<string[]> {
  const rows = await getDb()
    .select({ id: tracks.id })
    .from(tracks)
    .where(inArray(tracks.processing, ["pending", "processing"]))
    .orderBy(asc(tracks.updatedAt));
  return rows.map((r) => r.id);
}

export async function markProcessing(id: string, version: number): Promise<void> {
  await getDb().update(tracks)
    .set({ processing: "processing", processingError: null, updatedAt: new Date() })
    .where(and(eq(tracks.id, id), eq(tracks.version, version)));
  onTrackChanged();
}

/** Makes `version` live. Null when the track was deleted meanwhile. */
export async function markProcessed(id: string, version: number, result: { durationMs: number; peaks: number[]; hqExt: string }): Promise<Track | null> {
  const isLatest = sql`${tracks.version} = ${version}`;
  const [row] = await getDb().update(tracks)
    .set({
      ...result,
      liveVersion: version,
      // An upload that arrived during processing stays pending.
      processing: sql`case when ${isLatest} then 'ready' else ${tracks.processing} end`,
      processingError: sql`case when ${isLatest} then null else ${tracks.processingError} end`,
      updatedAt: new Date(),
    })
    .where(eq(tracks.id, id))
    .returning();
  onTrackChanged();
  return row ?? null;
}

/** Processing stopped for a reason that isn't the file's: back to pending, so `resumeProcessing` retries it at the next start. */
export async function markInterrupted(id: string, version: number, message: string): Promise<void> {
  await getDb().update(tracks)
    .set({ processing: "pending", processingError: message, updatedAt: new Date() })
    .where(and(eq(tracks.id, id), eq(tracks.version, version)));
  onTrackChanged();
}

/** The file itself can't be used: this version is given up. */
export async function markFailed(id: string, version: number, message: string): Promise<void> {
  await getDb().update(tracks)
    .set({ processing: "failed", processingError: message, updatedAt: new Date() })
    .where(and(eq(tracks.id, id), eq(tracks.version, version)));
  onTrackChanged();
}

// ---- Shapes sent out

const kindOf = (t: Track): TrackKind => (t.spotifyUrl || t.soundcloudUrl ? "released" : "unreleased");

/** What visitors may see: no code, no file paths, no processing details. */
export function toPublicTrack(t: Track): PublicTrack {
  return {
    id: t.id,
    slug: t.slug,
    title: t.title,
    bpm: t.bpm,
    key: t.key,
    kind: kindOf(t),
    spotifyUrl: t.spotifyUrl,
    soundcloudUrl: t.soundcloudUrl,
    downloadMode: t.downloadMode,
    durationMs: t.durationMs,
    peaks: downsample(t.peaks ?? [], PUBLIC_PEAKS),
    hasCover: t.coverExt != null,
    version: t.liveVersion ?? 0,
    publishedAt: t.firstPublishedAt?.toISOString() ?? null,
  };
}

/** What the bot and the admin see. */
export function toInternalTrack(t: Track): InternalTrack {
  return {
    id: t.id,
    slug: t.slug,
    title: t.title,
    bpm: t.bpm,
    key: t.key,
    kind: kindOf(t),
    spotifyUrl: t.spotifyUrl,
    soundcloudUrl: t.soundcloudUrl,
    status: t.status,
    downloadMode: t.downloadMode,
    downloadCode: t.downloadCode,
    version: t.version,
    liveVersion: t.liveVersion,
    processing: t.processing,
    processingError: t.processingError,
    durationMs: t.durationMs,
    original: { name: t.originalName, ext: t.originalExt, size: t.originalSize },
    hasCover: t.coverExt != null,
    publicUrl: `${env.publicUrl}/cx/${t.slug}`,
    discordChannelId: t.discordChannelId,
    discordMessageId: t.discordMessageId,
    plays: t.plays,
    downloads: t.downloads,
    createdAt: t.createdAt.toISOString(),
    firstPublishedAt: t.firstPublishedAt?.toISOString() ?? null,
  };
}
