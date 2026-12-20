CREATE TYPE "public"."download_mode" AS ENUM('stream_only', 'code', 'open');--> statement-breakpoint
CREATE TYPE "public"."processing_state" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."track_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"discord_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"bpm" integer,
	"key" text,
	"spotify_url" text,
	"soundcloud_url" text,
	"status" "track_status" DEFAULT 'draft' NOT NULL,
	"download_mode" "download_mode" DEFAULT 'stream_only' NOT NULL,
	"download_code" text,
	"version" integer DEFAULT 1 NOT NULL,
	"live_version" integer,
	"processing" "processing_state" DEFAULT 'pending' NOT NULL,
	"processing_error" text,
	"duration_ms" integer,
	"peaks" jsonb,
	"original_name" text NOT NULL,
	"original_ext" text NOT NULL,
	"original_size" bigint NOT NULL,
	"original_mime" text,
	"hq_ext" text,
	"cover_ext" text,
	"discord_channel_id" text,
	"discord_message_id" text,
	"plays" integer DEFAULT 0 NOT NULL,
	"downloads" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"first_published_at" timestamp with time zone,
	CONSTRAINT "tracks_slug_unique" UNIQUE("slug")
);
