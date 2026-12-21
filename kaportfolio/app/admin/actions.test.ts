import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { POST as UPLOAD } from "@/app/api/admin/tracks/route";
import { POST as REPLACE } from "@/app/api/admin/tracks/[id]/version/route";
import { createSession } from "@/lib/auth/session";
import { whenIdle } from "@/lib/cx/queue";
import { getTrack } from "@/lib/cx/tracks";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { sessions } from "@/lib/db/schema";
import { makeTone, processedTrack, resetMedia, tmp } from "@/test/fixtures";
import {
  logout,
  publishTrack,
  removeTrack,
  setDownloadCode,
  setDownloadMode,
  unpublishTrack,
  updateTrackInfo,
} from "./actions";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  }),
}));
// The request's cookies: a test sets `requestCookies.cx_session` to act as the admin.
const requestCookies = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name in requestCookies ? { name, value: requestCookies[name] } : undefined),
    delete: (name: string) => {
      delete requestCookies[name];
    },
  }),
}));

const ADMIN = "111111111111111111";
const MB100 = 100_000_000;
const TOO_LARGE = "Files over 100 MB must go through Discord.";

let id: string;

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => {
  await getDb().execute(sql`truncate tracks, sessions`);
  await resetMedia();
  for (const name of Object.keys(requestCookies)) delete requestCookies[name];
  vi.mocked(updateTag).mockClear();
  id = (await processedTrack("Late night")).id;
});
afterEach(whenIdle);
afterAll(closeDb);

async function loginAs(discordUserId: string) {
  requestCookies.cx_session = (await createSession(discordUserId)).token;
}

const upload = (url: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(url, { method: "POST", body, headers: { "x-filename": encodeURIComponent("été.wav"), "x-mime": "audio/wav", ...headers }, duplex: "half" } as RequestInit);
const wav = async () => readFile(await makeTone(tmp("a.wav"), 2, "wav"));
const ctx = (trackId: string) => ({ params: Promise.resolve({ id: trackId }) });

/** A body of `total` zero bytes, sent in 1 MB chunks, with no length announced. */
function zeros(total: number): ReadableStream<Uint8Array> {
  const chunk = new Uint8Array(1_000_000);
  let sent = 0;
  return new ReadableStream({
    pull(controller) {
      if (sent >= total) return controller.close();
      controller.enqueue(chunk);
      sent += chunk.byteLength;
    },
  });
}

test("every action refuses a visitor without a session", async () => {
  for (const call of [() => publishTrack(id), () => removeTrack(id), () => setDownloadCode(id, "1234")]) await expect(call()).rejects.toThrow("NEXT_REDIRECT");
  expect(await getTrack(id)).not.toBeNull();
});

test("a session of another account is no admin", async () => {
  await loginAs("999999999999999999");
  for (const call of [
    () => unpublishTrack(id),
    () => setDownloadMode(id, "open"),
    () => updateTrackInfo(id, { title: "Taken", bpm: "", key: "", spotifyUrl: "", soundcloudUrl: "" }),
  ]) await expect(call()).rejects.toThrow("NEXT_REDIRECT");
  expect(await getTrack(id)).toMatchObject({ title: "Late night", status: "draft", downloadMode: "stream_only" });
  expect(updateTag).not.toHaveBeenCalled();
});

test("the admin publishes, changes the code and edits infos with readable errors", async () => {
  await loginAs(ADMIN);
  expect(await publishTrack(id)).toEqual({ ok: true });
  expect(updateTag).toHaveBeenCalledWith("cx");
  expect(await setDownloadCode(id, "12a4")).toEqual({ ok: false, message: expect.stringMatching(/4 digits/) });
  expect(await updateTrackInfo(id, { title: "New", bpm: "", key: "f minor", spotifyUrl: "", soundcloudUrl: "" })).toEqual({ ok: true });
  expect(await getTrack(id)).toMatchObject({ title: "New", bpm: null, key: "Fm" });
  expect(await updateTrackInfo(id, { title: "New", bpm: "999", key: "", spotifyUrl: "", soundcloudUrl: "" })).toEqual({ ok: false, message: expect.stringMatching(/BPM/) });
  expect(await updateTrackInfo(id, { title: "  ", bpm: "", key: "", spotifyUrl: "", soundcloudUrl: "" })).toEqual({ ok: false, message: "Title can't be empty." });
});

test("the admin sets the mode, the code and the release links, and unpublishes", async () => {
  await loginAs(ADMIN);
  expect(await setDownloadMode(id, "code")).toEqual({ ok: true });
  expect((await getTrack(id))?.downloadCode).toMatch(/^\d{4}$/);
  expect(await setDownloadCode(id, "0420")).toEqual({ ok: true });
  expect(await setDownloadMode(id, "nope" as never)).toEqual({ ok: false, message: expect.stringMatching(/Download mode/) });
  expect(await updateTrackInfo(id, { title: "Late night", bpm: " 140 ", key: "", spotifyUrl: "https://open.spotify.com/track/abc", soundcloudUrl: "" })).toEqual({ ok: true });
  expect(await getTrack(id)).toMatchObject({ downloadMode: "code", downloadCode: "0420", bpm: 140, spotifyUrl: "https://open.spotify.com/track/abc", soundcloudUrl: null });
  expect(await publishTrack(id)).toEqual({ ok: true });
  expect(await unpublishTrack(id)).toEqual({ ok: true });
  expect((await getTrack(id))?.status).toBe("draft");
});

test("a track not processed yet can't be published, and the admin is told why", async () => {
  await loginAs(ADMIN);
  const res = await UPLOAD(upload("http://web/api/admin/tracks", await wav()));
  const fresh = await res.json();
  expect(await publishTrack(fresh.id)).toEqual({ ok: false, message: expect.stringMatching(/processed/) });
});

test("the admin deletes a track for good, and an unknown one is reported", async () => {
  await loginAs(ADMIN);
  expect(await removeTrack(id)).toEqual({ ok: true });
  expect(await getTrack(id)).toBeNull();
  expect(await removeTrack(id)).toEqual({ ok: false, message: "This track doesn't exist." });
});

test("logging out ends the session and goes home", async () => {
  await loginAs(ADMIN);
  await expect(logout()).rejects.toMatchObject({ message: "NEXT_REDIRECT", url: "/" });
  expect(requestCookies.cx_session).toBeUndefined();
  expect(await getDb().select().from(sessions)).toHaveLength(0);
});

test("the upload route refuses visitors and files over 100 MB", async () => {
  const visitor = await UPLOAD(upload("http://web/api/admin/tracks", await wav()));
  expect(visitor.status).toBe(401);
  const replaceByVisitor = await REPLACE(upload(`http://web/api/admin/tracks/${id}/version`, await wav()), ctx(id));
  expect(replaceByVisitor.status).toBe(401);

  await loginAs(ADMIN);
  const announced = await UPLOAD(upload("http://web/api/admin/tracks", await wav(), { "content-length": String(MB100 + 1) }));
  expect(announced.status).toBe(413);
  expect(await announced.json()).toMatchObject({ error: "too_large", message: TOO_LARGE });

  // No length announced: the cap is enforced while the file is written.
  const streamed = await REPLACE(upload(`http://web/api/admin/tracks/${id}/version`, zeros(MB100 + 1_000_000)), ctx(id));
  expect(streamed.status).toBe(413);
  expect(await streamed.json()).toMatchObject({ error: "too_large", message: TOO_LARGE });
  expect(await getTrack(id)).toMatchObject({ version: 1 });
});

test("the admin uploads a sound with an accented name and replaces its file", async () => {
  await loginAs(ADMIN);
  const res = await UPLOAD(upload("http://web/api/admin/tracks", await wav()));
  expect(res.status).toBe(201);
  const created = await res.json();
  expect(created).toMatchObject({ title: "Été", status: "draft", original: { name: "été.wav" } });

  const replaced = await REPLACE(upload(`http://web/api/admin/tracks/${id}/version`, await wav()), ctx(id));
  expect(replaced.status).toBe(200);
  expect(await replaced.json()).toMatchObject({ id, version: 2, liveVersion: 1 });

  const notAudio = await UPLOAD(upload("http://web/api/admin/tracks", "hello", { "x-filename": "notes.txt", "x-mime": "text/plain" }));
  expect(notAudio.status).toBe(415);
});
