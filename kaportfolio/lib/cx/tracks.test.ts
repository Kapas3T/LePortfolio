import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { tracks } from "@/lib/db/schema";
import * as ffmpeg from "./ffmpeg";
import { run } from "./ffmpeg";
import { makeTone, processedTrack, resetMedia, streamOf, tmp } from "@/test/fixtures";
import { resumeProcessing, whenIdle } from "./queue";
import { flacFile, hlsDir, hqFile, originalFile, trackDir, versionDir } from "./storage";
import {
  addVersion, createTrack, deleteTrack, getPublishedTracks, getTrack, getTrackByDiscordMessage, listTracks,
  recordDownload, recordPlay, setCover, toInternalTrack, toPublicTrack, updateTrack,
} from "./tracks";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), revalidateTag: vi.fn() }));

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => {
  await getDb().execute(sql`truncate tracks, sessions`);
  await resetMedia();
});
afterEach(async () => {
  await whenIdle();
  vi.restoreAllMocks();
});
afterAll(closeDb);

const tracksRoot = () => path.dirname(trackDir("any"));

test("an uploaded file becomes a draft, then a live version once processed", async () => {
  const t = await createTrack({ body: streamOf(await makeTone(tmp("a.wav"), 3, "wav")), filename: "late_night_v3.wav", maxBytes: 2 ** 30 });
  expect(t).toMatchObject({ title: "Late night v3", slug: "late-night-v3", status: "draft", processing: "pending", liveVersion: null });
  await whenIdle();
  const done = (await getTrack(t.id))!;
  expect(done).toMatchObject({ processing: "ready", liveVersion: 1, hqExt: "flac" });
  expect(done.peaks).toHaveLength(1000);
  expect(hqFile(done)).toBe(path.join(versionDir(t.id, 1), "hq.flac"));
  expect(existsSync(hqFile(done)!)).toBe(true);
});

test("an mp3 is kept as is for max quality", async () => {
  const t = await createTrack({ body: streamOf(await makeTone(tmp("a.mp3"), 2, "mp3")), filename: "a.mp3", maxBytes: 2 ** 30 });
  await whenIdle();
  const done = (await getTrack(t.id))!;
  expect(done).toMatchObject({ processing: "ready", hqExt: "mp3" });
  expect(existsSync(path.join(versionDir(t.id, 1), "hq.flac"))).toBe(false);
  expect(hqFile(done)).toBe(originalFile(t.id, 1, "mp3"));
});

test("the slug follows the title until the first publication, then never changes", async () => {
  const t = await processedTrack("Draft name");
  expect((await updateTrack(t.id, { title: "Late night prod" })).slug).toBe("late-night-prod");
  await updateTrack(t.id, { status: "published" });
  expect((await updateTrack(t.id, { title: "Renamed" })).slug).toBe("late-night-prod");
});

test("two tracks with the same title get distinct slugs", async () => {
  const tone = await makeTone(tmp("a.wav"), 1, "wav");
  const a = await createTrack({ body: streamOf(tone), filename: "a.wav", title: "Late night prod", maxBytes: 2 ** 30 });
  const b = await createTrack({ body: streamOf(tone), filename: "b.wav", title: "Late night prod", maxBytes: 2 ** 30 });
  expect([a.slug, b.slug]).toEqual(["late-night-prod", "late-night-prod-2"]);
  expect((await updateTrack(b.id, { title: "Late night prod" })).slug).toBe("late-night-prod-2");
});

test("publishing before the first version is processed is refused", async () => {
  const t = await createTrack({ body: streamOf(await makeTone(tmp("a.wav"), 2, "wav")), filename: "a.wav", maxBytes: 2 ** 30 });
  await expect(updateTrack(t.id, { status: "published" })).rejects.toMatchObject({ code: "not_ready" });
});

test("switching to code mode creates a 4-digit code once, and codes must be 4 digits", async () => {
  const t = await updateTrack((await processedTrack("x")).id, { downloadMode: "code" });
  expect(t.downloadCode).toMatch(/^\d{4}$/);
  expect((await updateTrack(t.id, { downloadMode: "open" })).downloadCode).toBe(t.downloadCode);
  await expect(updateTrack(t.id, { downloadCode: "12a4" })).rejects.toMatchObject({ code: "invalid" });
  expect((await updateTrack(t.id, { downloadCode: "0042" })).downloadCode).toBe("0042");
});

test("invalid BPM, key or links are refused with a message", async () => {
  const t = await processedTrack("x");
  const cases = [
    [{ bpm: 500 }, "BPM"], [{ bpm: 120.5 }, "BPM"], [{ key: "H" }, "Key"],
    [{ spotifyUrl: "http://x" }, "Spotify"], [{ soundcloudUrl: "https://evil.example/x" }, "SoundCloud"],
    [{ title: "  " }, "Title"], [{ title: "x".repeat(101) }, "Title"],
  ] as const;
  for (const [patch, field] of cases) {
    await expect(updateTrack(t.id, patch)).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining(field) });
  }
  expect(await updateTrack(t.id, { bpm: 140, key: "f#min", spotifyUrl: "https://open.spotify.com/track/1" }))
    .toMatchObject({ bpm: 140, key: "F#m", spotifyUrl: "https://open.spotify.com/track/1" });
  expect(await updateTrack(t.id, { bpm: null, key: null, spotifyUrl: null })).toMatchObject({ bpm: null, key: null, spotifyUrl: null });
});

test("a new version keeps the previous one live until it is processed", async () => {
  const t = await processedTrack("x");
  await updateTrack(t.id, { status: "published" });
  const v2 = await addVersion(t.id, { body: streamOf(await makeTone(tmp("b.wav"), 2, "wav")), filename: "b.wav", maxBytes: 2 ** 30 });
  expect(v2).toMatchObject({ version: 2, liveVersion: 1, status: "published" });
  await whenIdle();
  expect(await getTrack(t.id)).toMatchObject({ version: 2, liveVersion: 2 });
  expect(existsSync(versionDir(t.id, 1))).toBe(false);
});

test("a file that fails processing is marked failed and keeps nothing live", async () => {
  const t = await createTrack({ body: streamOf("hello"), filename: "a.wav", maxBytes: 2 ** 30 });
  await whenIdle();
  const failed = (await getTrack(t.id))!;
  expect(failed).toMatchObject({ processing: "failed", liveVersion: null });
  expect(failed.processingError).toMatch(/audio/);
  expect(existsSync(versionDir(t.id, 1))).toBe(false);
});

test("a new version that fails leaves the previous one live", async () => {
  const t = await processedTrack("x");
  await addVersion(t.id, { body: streamOf("hello"), filename: "b.wav", maxBytes: 2 ** 30 });
  await whenIdle();
  const after = (await getTrack(t.id))!;
  expect(after).toMatchObject({ version: 2, liveVersion: 1, processing: "failed", hqExt: "flac" });
  expect(existsSync(hqFile(after)!)).toBe(true);
  expect(existsSync(versionDir(t.id, 2))).toBe(false);
});

test("a failure that isn't the file's fault keeps the upload, and processing resumes after a restart", async () => {
  const t = await processedTrack("x");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(ffmpeg, "encodeFlac").mockRejectedValueOnce(new Error("ffmpeg was killed by SIGKILL"));
  await addVersion(t.id, { body: streamOf(await makeTone(tmp("b.wav"), 2, "wav")), filename: "b.wav", maxBytes: 2 ** 30 });
  await whenIdle();
  const interrupted = (await getTrack(t.id))!;
  expect(interrupted).toMatchObject({ version: 2, liveVersion: 1, processing: "pending" });
  expect(interrupted.processingError).toBeTruthy();
  expect(log).toHaveBeenCalled();
  expect(existsSync(originalFile(t.id, 2, "wav"))).toBe(true); // the upload is kept
  expect(existsSync(hlsDir(t.id, 2))).toBe(false); // what was derived from it is not
  expect(existsSync(flacFile(t.id, 2))).toBe(false);
  expect(existsSync(hqFile(interrupted)!)).toBe(true); // v1 still plays
  await resumeProcessing(); // what instrumentation.ts does at startup
  await whenIdle();
  expect(await getTrack(t.id)).toMatchObject({ version: 2, liveVersion: 2, processing: "ready", processingError: null });
});

test("a version uploaded before the first one is processed waits for its own turn", async () => {
  const t = await createTrack({ body: streamOf(await makeTone(tmp("a.wav"), 2, "wav")), filename: "a.wav", maxBytes: 2 ** 30 });
  await addVersion(t.id, { body: streamOf(await makeTone(tmp("b.wav"), 2, "wav")), filename: "b.wav", maxBytes: 2 ** 30 });
  await whenIdle();
  expect(await getTrack(t.id)).toMatchObject({ version: 2, liveVersion: 2, processing: "ready" });
  expect(existsSync(versionDir(t.id, 1))).toBe(false);
  expect(existsSync(originalFile(t.id, 2, "wav"))).toBe(true);
});

test("uploads over the cap are refused and leave no file", async () => {
  const tone = await makeTone(tmp("a.wav"), 2, "wav");
  await expect(createTrack({ body: streamOf(tone), filename: "a.wav", maxBytes: 1000 })).rejects.toMatchObject({ code: "too_large" });
  expect(await listTracks()).toHaveLength(0);
  expect(existsSync(tracksRoot()) ? readdirSync(tracksRoot()) : []).toEqual([]);
  const t = await processedTrack("x");
  await expect(addVersion(t.id, { body: streamOf(tone), filename: "b.wav", maxBytes: 1000 })).rejects.toMatchObject({ code: "too_large" });
  expect(await getTrack(t.id)).toMatchObject({ version: 1, liveVersion: 1 });
  expect(existsSync(versionDir(t.id, 2))).toBe(false);
});

test("files that are not audio by name or type are refused before anything is written", async () => {
  await expect(createTrack({ body: streamOf("hello"), filename: "notes.txt", mime: "text/plain", maxBytes: 2 ** 30 })).rejects.toMatchObject({ code: "not_audio" });
  expect(await listTracks()).toHaveLength(0);
});

test("public tracks never carry the code, the paths or the processing details", async () => {
  const t = await updateTrack((await processedTrack("x")).id, { status: "published", downloadMode: "code" });
  const pub = toPublicTrack(t);
  expect(pub).not.toHaveProperty("downloadCode");
  expect(JSON.stringify(pub)).not.toContain(`"${t.downloadCode}"`);
  expect(JSON.stringify(pub)).not.toContain(process.env.MEDIA_DIR!.replace("./", ""));
  expect(pub.peaks).toHaveLength(128);
  expect(Object.keys(pub).sort()).toEqual(["bpm", "downloadMode", "durationMs", "hasCover", "id", "key", "kind", "peaks", "publishedAt", "slug", "soundcloudUrl", "spotifyUrl", "title", "version"]);
});

test("internal tracks carry the public link and the kind", async () => {
  const t = await updateTrack((await processedTrack("Late night")).id, { soundcloudUrl: "https://soundcloud.com/kapas/late-night" });
  expect(toInternalTrack(t)).toMatchObject({ publicUrl: "http://localhost:3000/cx/late-night", kind: "released", original: { name: "tone.wav", ext: "wav" } });
  expect(toPublicTrack(await updateTrack(t.id, { soundcloudUrl: null })).kind).toBe("unreleased");
});

test("the public list holds published, playable tracks, newest publication first", async () => {
  const a = await processedTrack("A");
  const b = await processedTrack("B");
  await processedTrack("Draft");
  await updateTrack(b.id, { status: "published" });
  await updateTrack(a.id, { status: "published" });
  expect((await getPublishedTracks()).map((t) => t.title)).toEqual(["A", "B"]);
});

test("a track is found by its Discord card, and plays and downloads are counted", async () => {
  const t = await createTrack({ body: streamOf(await makeTone(tmp("a.wav"), 1, "wav")), filename: "a.wav", discordChannelId: "c1", discordMessageId: "m1", maxBytes: 2 ** 30 });
  expect((await getTrackByDiscordMessage("m1"))?.id).toBe(t.id);
  expect(await getTrackByDiscordMessage("m2")).toBeNull();
  await recordPlay(t.id);
  await recordPlay(t.id);
  await recordDownload(t.id);
  expect(await getTrack(t.id)).toMatchObject({ plays: 2, downloads: 1 });
});

test("when two tracks share a Discord card, the newest one answers for it", async () => {
  // A retried upload whose first answer was lost leaves a duplicate draft: replies must reach the newest.
  const tone = await makeTone(tmp("a.wav"), 1, "wav");
  const upload = () => createTrack({ body: streamOf(tone), filename: "a.wav", discordChannelId: "c1", discordMessageId: "m1", maxBytes: 2 ** 30 });
  const older = await upload();
  await getDb().update(tracks).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(tracks.id, older.id));
  const newer = await upload();
  expect((await getTrackByDiscordMessage("m1"))?.id).toBe(newer.id);
});

test("a cover is stored by its real image type, and anything else is refused", async () => {
  const t = await processedTrack("x");
  const png = tmp("cover.png");
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=16x16", "-frames:v", "1", png]);
  const withCover = await setCover(t.id, { body: streamOf(png), filename: "cover.png", mime: "image/png" });
  expect(withCover.coverExt).toBe("png");
  expect(toPublicTrack(withCover).hasCover).toBe(true);
  await expect(setCover(t.id, { body: streamOf("hello"), filename: "notes.txt", mime: "text/plain" })).rejects.toMatchObject({ code: "invalid" });
  await expect(setCover(t.id, { body: streamOf("hello"), filename: "fake.png", mime: "image/png" })).rejects.toMatchObject({ code: "invalid" });
  expect(readdirSync(trackDir(t.id)).filter((f) => f.startsWith("cover"))).toEqual(["cover.png"]);
});

test("deleting a track removes its row and its files", async () => {
  const t = await processedTrack("x");
  await deleteTrack(t.id);
  expect(existsSync(trackDir(t.id))).toBe(false);
  expect(await getTrack(t.id)).toBeNull();
  await expect(deleteTrack(t.id)).rejects.toMatchObject({ code: "not_found" });
  expect(await getTrack("not-a-uuid")).toBeNull();
});

test("two uploads in a row are processed one after the other", async () => {
  const tone = await makeTone(tmp("a.wav"), 2, "wav");
  const a = await createTrack({ body: streamOf(tone), filename: "a.wav", maxBytes: 2 ** 30 });
  const b = await createTrack({ body: streamOf(tone), filename: "b.wav", maxBytes: 2 ** 30 });
  await whenIdle();
  expect(await getTrack(a.id)).toMatchObject({ processing: "ready", liveVersion: 1 });
  expect(await getTrack(b.id)).toMatchObject({ processing: "ready", liveVersion: 1 });
});
