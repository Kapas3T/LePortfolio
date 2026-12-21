"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { destroySession, requireAdmin } from "@/lib/auth/session";
import { CX_TAG } from "@/lib/cx/cache";
import { deleteTrack, updateTrack } from "@/lib/cx/tracks";
import type { DownloadMode } from "@/lib/cx/types";
import { TrackError } from "@/lib/server/http";

// The admin's changes. Each one checks the session first (a visitor is sent to the login), then the track service,
// whose messages are written to be shown as they are, then expires the public list and re-renders the admin.

export type ActionResult = { ok: true } | { ok: false; message: string };

export type TrackInfoFields = { title: string; bpm: string; key: string; spotifyUrl: string; soundcloudUrl: string };

async function asAdmin(change: () => Promise<unknown>): Promise<ActionResult> {
  await requireAdmin();
  try {
    await change();
  } catch (e) {
    if (e instanceof TrackError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "Something went wrong. Try again." };
  }
  updateTag(CX_TAG);
  return { ok: true };
}

/** A form field: trimmed, and empty means none. */
const optional = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

export async function publishTrack(id: string): Promise<ActionResult> {
  return asAdmin(() => updateTrack(id, { status: "published" }));
}

export async function unpublishTrack(id: string): Promise<ActionResult> {
  return asAdmin(() => updateTrack(id, { status: "draft" }));
}

export async function setDownloadMode(id: string, mode: DownloadMode): Promise<ActionResult> {
  return asAdmin(() => updateTrack(id, { downloadMode: mode }));
}

export async function setDownloadCode(id: string, code: string): Promise<ActionResult> {
  return asAdmin(() => updateTrack(id, { downloadCode: code }));
}

export async function updateTrackInfo(id: string, fields: TrackInfoFields): Promise<ActionResult> {
  return asAdmin(() =>
    updateTrack(id, {
      title: fields.title,
      bpm: optional(fields.bpm),
      key: optional(fields.key),
      spotifyUrl: optional(fields.spotifyUrl),
      soundcloudUrl: optional(fields.soundcloudUrl),
    }),
  );
}

/** The track and its files, for good. */
export async function removeTrack(id: string): Promise<ActionResult> {
  return asAdmin(() => deleteTrack(id));
}

/** Ends this browser's session, if it has one, and goes home. */
export async function logout(): Promise<void> {
  await destroySession();
  redirect("/");
}
