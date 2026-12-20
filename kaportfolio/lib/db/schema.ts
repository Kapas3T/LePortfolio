import { bigint, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const trackStatus = pgEnum("track_status", ["draft", "published"]);
export const downloadMode = pgEnum("download_mode", ["stream_only", "code", "open"]);
export const processingState = pgEnum("processing_state", ["pending", "processing", "ready", "failed"]);

export const tracks = pgTable("tracks", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  bpm: integer("bpm"),
  key: text("key"),
  spotifyUrl: text("spotify_url"),
  soundcloudUrl: text("soundcloud_url"),
  status: trackStatus("status").notNull().default("draft"),
  downloadMode: downloadMode("download_mode").notNull().default("stream_only"),
  downloadCode: text("download_code"),
  version: integer("version").notNull().default(1),
  liveVersion: integer("live_version"),
  processing: processingState("processing").notNull().default("pending"),
  processingError: text("processing_error"),
  durationMs: integer("duration_ms"),
  peaks: jsonb("peaks").$type<number[]>(),
  originalName: text("original_name").notNull(),
  originalExt: text("original_ext").notNull(),
  originalSize: bigint("original_size", { mode: "number" }).notNull(),
  originalMime: text("original_mime"),
  hqExt: text("hq_ext"),
  coverExt: text("cover_ext"),
  discordChannelId: text("discord_channel_id"),
  discordMessageId: text("discord_message_id"),
  plays: integer("plays").notNull().default(0),
  downloads: integer("downloads").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  discordUserId: text("discord_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type Track = typeof tracks.$inferSelect;
export type NewTrack = typeof tracks.$inferInsert;
