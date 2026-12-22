import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { whenIdle } from "@/lib/cx/queue";
import { signPath } from "@/lib/cx/sign";
import { hlsDir, hqFile, originalFile } from "@/lib/cx/storage";
import { createSession } from "@/lib/auth/session";
import { getTrack, updateTrack } from "@/lib/cx/tracks";
import type { DownloadMode } from "@/lib/cx/types";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { tracks } from "@/lib/db/schema";
import { env } from "@/lib/server/env";
import { processedTrack, resetMedia } from "@/test/fixtures";
import { POST as downloadPOST } from "./[id]/download/route";
import { GET as fileGET } from "./[id]/file/route";
import { GET as hqGET } from "./[id]/hq/route";
import { POST as playPOST } from "./[id]/play/route";
import { GET as streamGET } from "./[id]/stream.m3u8/route";
import { GET as keyGET } from "./[id]/v/[version]/key/route";
import { GET as segGET } from "./[id]/v/[version]/seg/[file]/route";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), revalidateTag: vi.fn() }));
// The routes read the session cookie; a test sets `requestCookies.cx_session` to act as the admin.
const requestCookies = vi.hoisted(() => ({}) as Record<string, string>);
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in requestCookies ? { name, value: requestCookies[name] } : undefined) }),
}));

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => {
  await getDb().execute(sql`truncate tracks, sessions`);
  await resetMedia();
  for (const name of Object.keys(requestCookies)) delete requestCookies[name];
});
afterEach(whenIdle);
afterAll(closeDb);

const req = (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers });
const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });
/** "?e=…&s=…" of a signed path. */
const query = (signed: string) => signed.slice(signed.indexOf("?"));

async function publishedTrack({ mode, title = "Late night" }: { mode: DownloadMode; title?: string }) {
  const t = await processedTrack(title);
  return updateTrack(t.id, { status: "published", downloadMode: mode });
}

const playlist = async (id: string) => (await streamGET(req(`/api/cx/${id}/stream.m3u8`), params({ id }))).text();
const key = (id: string, version: number, q = "") =>
  keyGET(req(`/api/cx/${id}/v/${version}/key${q}`), params({ id, version: String(version) }));
const seg = (id: string, version: number, file: string, q = "") =>
  segGET(req(`/api/cx/${id}/v/${version}/seg/${file}${q}`), params({ id, version: String(version), file }));
const file = (id: string, q = "") => fileGET(req(`/api/cx/${id}/file${q}`), params({ id }));

const download = (id: string, code: string | undefined, ip: string) =>
  downloadPOST(
    req(`/api/cx/${id}/download`, { "cf-connecting-ip": ip, "content-type": "application/json" }, { method: "POST", body: JSON.stringify({ code }) }),
    params({ id }),
  );
/** The signed link of a successful download, as a query string. */
async function downloadLink(id: string): Promise<string> {
  const res = await download(id, undefined, "5.5.5.5");
  expect(res.status).toBe(200);
  return query((await res.json()).url);
}

test("the playlist only contains signed, expiring URLs and never the raw key", async () => {
  const t = await publishedTrack({ mode: "stream_only" });
  const res = await streamGET(req(`/api/cx/${t.id}/stream.m3u8`), params({ id: t.id }));
  expect(res.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
  expect(res.headers.get("cache-control")).toBe("no-store");
  const body = await res.text();
  expect(body).not.toMatch(/URI="key"/);
  expect(body).toMatch(new RegExp(`URI="/api/cx/${t.id}/v/1/key\\?e=\\d+&s=[\\w-]+"`));
  const segments = body.split("\n").filter((l) => l.includes("seg_"));
  expect(segments.length).toBeGreaterThan(0);
  for (const line of segments) expect(line).toMatch(new RegExp(`^/api/cx/${t.id}/v/1/seg/seg_\\d{3,}\\.ts\\?e=\\d+&s=[\\w-]+$`));
  const keyBytes = await readFile(join(hlsDir(t.id, 1), "key.bin"));
  expect(body).not.toContain(keyBytes.toString("hex"));
  expect(body).not.toContain(env.mediaDir);
});

test("tracks longer than 999 segments keep playing: seg_1000.ts is signed and served", async () => {
  // ffmpeg's seg_%03d grows to four digits past 999 segments (about 100 minutes).
  const t = await publishedTrack({ mode: "stream_only" });
  const dir = hlsDir(t.id, 1);
  const stored = await readFile(join(dir, "index.m3u8"), "utf8");
  await writeFile(join(dir, "index.m3u8"), stored.replace("#EXT-X-ENDLIST", "#EXTINF:6.000000,\nseg_1000.ts\n#EXT-X-ENDLIST"));
  await writeFile(join(dir, "seg_1000.ts"), await readFile(join(dir, "seg_000.ts")));
  const line = (await playlist(t.id)).split("\n").find((l) => l.includes("seg_1000.ts"));
  expect(line).toMatch(new RegExp(`^/api/cx/${t.id}/v/1/seg/seg_1000\\.ts\\?e=\\d+&s=[\\w-]+$`));
  const res = await seg(t.id, 1, "seg_1000.ts", query(line!));
  expect(res.status).toBe(200);
  expect(Buffer.from(await res.arrayBuffer())).toEqual(await readFile(join(dir, "seg_000.ts")));
});

test("drafts and unknown tracks give 404 to visitors", async () => {
  const draft = await updateTrack((await processedTrack("Draft")).id, { downloadMode: "open" });
  for (const id of [draft.id, randomUUID(), "not-a-uuid"]) {
    expect((await streamGET(req(`/api/cx/${id}/stream.m3u8`), params({ id }))).status).toBe(404);
    expect((await hqGET(req(`/api/cx/${id}/hq`), params({ id }))).status).toBe(404);
    expect((await download(id, undefined, "1.1.1.1")).status).toBe(404);
  }
  // Even with valid signatures, nothing of a draft is served.
  const base = `/api/cx/${draft.id}`;
  expect((await key(draft.id, 1, query(signPath(`${base}/v/1/key`, 600)))).status).toBe(404);
  expect((await seg(draft.id, 1, "seg_000.ts", query(signPath(`${base}/v/1/seg/seg_000.ts`, 600)))).status).toBe(404);
  expect((await file(draft.id, query(signPath(`${base}/file`, 60)))).status).toBe(404);
});

test("key and segment URLs refuse a missing, wrong or expired signature", async () => {
  const t = await publishedTrack({ mode: "code" });
  const body = await playlist(t.id);
  const keyUrl = /URI="([^"]+)"/.exec(body)![1];
  const segUrl = body.split("\n").find((l) => l.startsWith(`/api/cx/${t.id}/v/1/seg/seg_000.ts?`))!;

  // The playlist's own URLs open the key and the segments.
  const keyRes = await key(t.id, 1, query(keyUrl));
  expect(keyRes.status).toBe(200);
  expect(keyRes.headers.get("content-type")).toBe("application/octet-stream");
  expect(keyRes.headers.get("cache-control")).toBe("no-store");
  expect(Buffer.from(await keyRes.arrayBuffer())).toEqual(await readFile(join(hlsDir(t.id, 1), "key.bin")));
  const segRes = await seg(t.id, 1, "seg_000.ts", query(segUrl));
  expect(segRes.status).toBe(200);
  expect(segRes.headers.get("content-type")).toBe("video/mp2t");
  expect(segRes.headers.get("cache-control")).toBe("private, max-age=21600");
  expect(Buffer.from(await segRes.arrayBuffer())).toEqual(await readFile(join(hlsDir(t.id, 1), "seg_000.ts")));

  const keyPath = `/api/cx/${t.id}/v/1/key`;
  const segPath = `/api/cx/${t.id}/v/1/seg/seg_000.ts`;
  const expired = (path: string) => query(signPath(path, 600, Date.now() - 700_000));
  const tampered = query(keyUrl).replace(/s=(.)/, (_, c: string) => `s=${c === "A" ? "B" : "A"}`);
  for (const q of ["", "?e=9999999999", expired(keyPath), tampered, query(segUrl)]) {
    const res = await key(t.id, 1, q);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  }
  for (const q of ["", expired(segPath), query(keyUrl)]) expect((await seg(t.id, 1, "seg_000.ts", q)).status).toBe(403);

  // A signed name that isn't a segment of the ladder is still refused.
  for (const name of ["key.bin", "index.m3u8", "seg_999.ts"]) {
    expect((await seg(t.id, 1, name, query(signPath(`/api/cx/${t.id}/v/1/seg/${name}`, 600)))).status).toBe(404);
  }
});

test("while version 2 is processing, the playlist still serves version 1", async () => {
  const t = await publishedTrack({ mode: "stream_only" });
  await getDb().update(tracks).set({ version: 2, liveVersion: 1, processing: "processing" }).where(eq(tracks.id, t.id));
  const body = await playlist(t.id);
  expect(body).toContain(`/api/cx/${t.id}/v/1/key?`);
  expect(body).toContain(`/api/cx/${t.id}/v/1/seg/seg_000.ts?`);
  expect(body).not.toContain("/v/2/");
  const v1Key = query(/URI="([^"]+)"/.exec(body)![1]);
  expect((await key(t.id, 1, v1Key)).status).toBe(200);
  // Version 2 is not live yet: its URLs, even signed, give nothing.
  expect((await key(t.id, 2, query(signPath(`/api/cx/${t.id}/v/2/key`, 600)))).status).toBe(404);
  // Once version 2 goes live, version 1's URLs give 404: the player reloads the playlist.
  await getDb().update(tracks).set({ liveVersion: 2, processing: "ready" }).where(eq(tracks.id, t.id));
  expect((await key(t.id, 1, v1Key)).status).toBe(404);
  expect((await seg(t.id, 1, "seg_000.ts", query(signPath(`/api/cx/${t.id}/v/1/seg/seg_000.ts`, 600)))).status).toBe(404);
});

test("max quality is only served in open mode and supports Safari's bytes=0-1 probe", async () => {
  const t = await publishedTrack({ mode: "open" });
  const res = await hqGET(req(`/api/cx/${t.id}/hq`, { range: "bytes=0-1" }), params({ id: t.id }));
  expect(res.status).toBe(206);
  expect(res.headers.get("content-range")).toMatch(/^bytes 0-1\/\d+$/);
  expect((await res.arrayBuffer()).byteLength).toBe(2);
  const invalid = await hqGET(req(`/api/cx/${t.id}/hq`, { range: "bytes=99999999-" }), params({ id: t.id }));
  expect(invalid.status).toBe(416);
  const flac = await readFile(hqFile(t)!);
  expect(invalid.headers.get("content-range")).toBe(`bytes */${flac.length}`);

  const full = await hqGET(req(`/api/cx/${t.id}/hq`), params({ id: t.id }));
  expect(full.status).toBe(200);
  expect(full.headers.get("accept-ranges")).toBe("bytes");
  expect(full.headers.get("content-type")).toBe("audio/flac");
  expect(full.headers.get("cache-control")).toMatch(/^private\b/);
  expect(full.headers.get("content-length")).toBe(String(flac.length));
  expect(Buffer.from(await full.arrayBuffer())).toEqual(flac);
  // The player's ?v= only makes a new cache entry per version: whatever it says, the live version is served.
  const stale = await hqGET(req(`/api/cx/${t.id}/hq?v=99`), params({ id: t.id }));
  expect(Buffer.from(await stale.arrayBuffer())).toEqual(flac);
  const tail = await hqGET(req(`/api/cx/${t.id}/hq`, { range: "bytes=-10" }), params({ id: t.id }));
  expect(tail.headers.get("content-range")).toBe(`bytes ${flac.length - 10}-${flac.length - 1}/${flac.length}`);
  expect(Buffer.from(await tail.arrayBuffer())).toEqual(flac.subarray(flac.length - 10));

  const locked = await publishedTrack({ mode: "code" });
  expect((await hqGET(req(`/api/cx/${locked.id}/hq`), params({ id: locked.id }))).status).toBe(404);
});

test("the admin's session streams a draft and the max-quality file in every mode", async () => {
  const draft = await updateTrack((await processedTrack("Draft")).id, { downloadMode: "stream_only" });
  expect(draft.status).not.toBe("published");
  expect((await streamGET(req(`/api/cx/${draft.id}/stream.m3u8`), params({ id: draft.id }))).status).toBe(404);
  expect((await hqGET(req(`/api/cx/${draft.id}/hq`), params({ id: draft.id }))).status).toBe(404);

  requestCookies.cx_session = (await createSession("111111111111111111")).token;
  expect((await streamGET(req(`/api/cx/${draft.id}/stream.m3u8`), params({ id: draft.id }))).status).toBe(200);
  expect((await hqGET(req(`/api/cx/${draft.id}/hq`), params({ id: draft.id }))).status).toBe(200);
  for (const mode of ["code", "stream_only"] as const) {
    const t = await publishedTrack({ mode });
    expect((await hqGET(req(`/api/cx/${t.id}/hq`), params({ id: t.id }))).status).toBe(200);
  }

  requestCookies.cx_session = "forged";
  expect((await hqGET(req(`/api/cx/${draft.id}/hq`), params({ id: draft.id }))).status).toBe(404);
});

test("code mode: wrong codes count down, the fifth locks, the right one gives a one-minute link", async () => {
  const t = await publishedTrack({ mode: "code" });
  const wrong = t.downloadCode === "0000" ? "1111" : "0000";
  const first = await download(t.id, wrong, "9.9.9.9");
  expect(first.status).toBe(401);
  expect(await first.json()).toEqual({ error: "wrong_code", remaining: 4 });
  for (let i = 0; i < 3; i++) await download(t.id, wrong, "9.9.9.9");
  const fifth = await download(t.id, wrong, "9.9.9.9");
  expect(fifth.status).toBe(429);
  const { error, retryAfterMs } = await fifth.json();
  expect(error).toBe("locked");
  expect(retryAfterMs).toBeGreaterThan(899_000);
  expect(retryAfterMs).toBeLessThanOrEqual(900_000);
  expect((await download(t.id, t.downloadCode!, "9.9.9.9")).status).toBe(429); // locked, even with the right code
  const ok = await download(t.id, t.downloadCode!, "8.8.8.8");
  expect(ok.status).toBe(200);
  const { url } = await ok.json();
  expect(url).toMatch(new RegExp(`^/api/cx/${t.id}/file\\?e=\\d+&s=`));
  const expiresIn = Number(new URL(url, "http://x").searchParams.get("e")) - Date.now() / 1000;
  expect(expiresIn).toBeGreaterThan(55);
  expect(expiresIn).toBeLessThanOrEqual(60);

  // No code, or a body that isn't JSON, is a wrong code.
  expect(await (await download(t.id, undefined, "7.7.7.7")).json()).toEqual({ error: "wrong_code", remaining: 4 });
  const notJson = await downloadPOST(req(`/api/cx/${t.id}/download`, { "cf-connecting-ip": "7.7.7.7" }, { method: "POST", body: "{" }), params({ id: t.id }));
  expect(await notJson.json()).toEqual({ error: "wrong_code", remaining: 3 });
});

/** A code request whose body arrives `delayMs` after its headers, like a slow upload. */
function slowDownload(id: string, code: string, ip: string, delayMs: number) {
  const bytes = new TextEncoder().encode(JSON.stringify({ code }));
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      controller.enqueue(bytes);
      controller.close();
    },
  });
  const init = { method: "POST", headers: { "cf-connecting-ip": ip, "content-type": "application/json" }, body, duplex: "half" };
  return downloadPOST(new Request(`http://localhost/api/cx/${id}/download`, init as RequestInit), params({ id }));
}

test("concurrent guesses can't get past the lock, and the right code doesn't lift it", async () => {
  const t = await publishedTrack({ mode: "code" });
  const wrongs = Array.from({ length: 30 }, (_, i) => String(i).padStart(4, "0")).filter((c) => c !== t.downloadCode).slice(0, 20);
  // Every request passes its first checks before any body arrives; the right code comes last.
  const responses = await Promise.all([...wrongs, t.downloadCode!].map((code) => slowDownload(t.id, code, "6.6.6.6", 500)));
  const statuses = responses.map((r) => r.status);
  expect(statuses.filter((s) => s === 401)).toHaveLength(4);
  expect(statuses.filter((s) => s === 200)).toHaveLength(0);
  expect(statuses.at(-1)).toBe(429);
  expect((await download(t.id, t.downloadCode!, "6.6.6.6")).status).toBe(429);
});

test("a code body over 1 KB is refused with 413 before it is read, and counts no try", async () => {
  const t = await publishedTrack({ mode: "code" });
  const big = await downloadPOST(
    req(`/api/cx/${t.id}/download`, { "cf-connecting-ip": "4.4.4.4", "content-length": "1025" }, { method: "POST", body: JSON.stringify({ code: t.downloadCode }) }),
    params({ id: t.id }),
  );
  expect(big.status).toBe(413);
  expect(await big.json()).toEqual({ error: "too_large" });
  const wrong = t.downloadCode === "0000" ? "1111" : "0000";
  expect(await (await download(t.id, wrong, "4.4.4.4")).json()).toEqual({ error: "wrong_code", remaining: 4 });
});

test("a code body with no length is read up to 1 KB only, then refused with 413", async () => {
  const t = await publishedTrack({ mode: "code" });
  // 64 KB of valid JSON holding the right code, pulled 512 bytes at a time: only the first kilobyte or so is read.
  const json = new TextEncoder().encode(" ".repeat(64 * 1024 - 20) + JSON.stringify({ code: t.downloadCode }).padEnd(20));
  let pulled = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled * 512 >= json.length) return controller.close();
      controller.enqueue(json.subarray(pulled * 512, ++pulled * 512));
    },
  }, { highWaterMark: 0 });
  const init = { method: "POST", headers: { "cf-connecting-ip": "3.3.3.3" }, body, duplex: "half" };
  const res = await downloadPOST(new Request(`http://localhost/api/cx/${t.id}/download`, init as RequestInit), params({ id: t.id }));
  expect(res.status).toBe(413);
  expect(pulled).toBeLessThanOrEqual(4);
  // A small body without a length is still read.
  const small = { method: "POST", headers: { "cf-connecting-ip": "3.3.3.3" }, body: new Blob([JSON.stringify({ code: t.downloadCode })]).stream(), duplex: "half" };
  expect((await downloadPOST(new Request(`http://localhost/api/cx/${t.id}/download`, small as RequestInit), params({ id: t.id }))).status).toBe(200);
});

test("IPv6 visitors are limited by their /64, IPv4-mapped addresses as IPv4", async () => {
  const t = await publishedTrack({ mode: "code" });
  const wrong = t.downloadCode === "0000" ? "1111" : "0000";
  for (let i = 1; i <= 5; i++) await download(t.id, wrong, `2001:db8:1:2::${i.toString(16)}`);
  expect((await download(t.id, t.downloadCode!, "2001:db8:1:2:ffff:ffff:ffff:ffff")).status).toBe(429);
  expect((await download(t.id, t.downloadCode!, "2001:DB8:1:2:0:0:0:abcd")).status).toBe(429);
  expect((await download(t.id, t.downloadCode!, "2001:db8:1:3::1")).status).toBe(200);
  for (let i = 0; i < 5; i++) await download(t.id, wrong, "203.0.113.9");
  expect((await download(t.id, t.downloadCode!, "::ffff:203.0.113.9")).status).toBe(429);
});

test("100 wrong codes on one track, from any addresses, lock its code for everyone", async () => {
  const t = await publishedTrack({ mode: "code" });
  const other = await publishedTrack({ mode: "code", title: "Other" });
  const wrong = t.downloadCode === "0000" ? "1111" : "0000";
  const ip = (i: number) => `198.51.${Math.floor(i / 250)}.${(i % 250) + 1}`;
  for (let i = 0; i < 99; i++) expect((await download(t.id, wrong, ip(i))).status).toBe(401);
  const hundredth = await download(t.id, wrong, ip(99));
  expect(hundredth.status).toBe(429);
  expect((await hundredth.json()).retryAfterMs).toBeGreaterThan(899_000);
  expect((await download(t.id, t.downloadCode!, "192.0.2.77")).status).toBe(429); // a new visitor, the right code
  expect((await download(other.id, other.downloadCode!, "192.0.2.77")).status).toBe(200); // other tracks are not affected
});

test("stream-only tracks have no download, open tracks need no code", async () => {
  const t = await publishedTrack({ mode: "stream_only" });
  const res = await download(t.id, undefined, "1.1.1.1");
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ error: "not_downloadable" });
  const open = await publishedTrack({ mode: "open" });
  expect((await download(open.id, undefined, "1.1.1.1")).status).toBe(200);
});

test("the file keeps an accented title in its name and counts the download", async () => {
  const t = await publishedTrack({ mode: "open", title: "Été 2026" });
  const res = await file(t.id, await downloadLink(t.id));
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("audio/wav");
  expect(res.headers.get("content-disposition")).toBe(
    `attachment; filename="Ete 2026 (kapas).wav"; filename*=UTF-8''%C3%89t%C3%A9%202026%20%28kapas%29.wav`,
  );
  expect(Buffer.from(await res.arrayBuffer())).toEqual(await readFile(originalFile(t.id, 1, "wav")));
  expect((await getTrack(t.id))?.downloads).toBe(1);

  // Characters that can't go in the plain name become "_", the full name stays in filename*.
  const title = 'Yoru 夜 🌙 "live"\\';
  await updateTrack(t.id, { title });
  const odd = await file(t.id, await downloadLink(t.id));
  expect(odd.headers.get("content-disposition")).toBe(
    `attachment; filename="Yoru _ _ _live__ (kapas).wav"; filename*=UTF-8''Yoru%20%E5%A4%9C%20%F0%9F%8C%99%20%22live%22%5C%20%28kapas%29.wav`,
  );
  await odd.arrayBuffer();
  expect((await getTrack(t.id))?.downloads).toBe(2);

  // RFC 8187 leaves only letters, digits and !#$&+-.^_`|~ unencoded: an apostrophe (and *) is encoded too.
  await updateTrack(t.id, { title: "Don't*" });
  const apostrophe = await file(t.id, await downloadLink(t.id));
  expect(apostrophe.headers.get("content-disposition")).toBe(
    `attachment; filename="Don't* (kapas).wav"; filename*=UTF-8''Don%27t%2A%20%28kapas%29.wav`,
  );
  await apostrophe.arrayBuffer();

  // Without a valid, unexpired signature: nothing, and nothing counted.
  for (const q of ["", query(signPath(`/api/cx/${t.id}/file`, 60, Date.now() - 61_000)), query(signPath(`/api/cx/${t.id}/hq`, 60))]) {
    expect((await file(t.id, q)).status).toBe(403);
  }
  expect((await getTrack(t.id))?.downloads).toBe(3);
});

test("a download serves the live version's original while a newer upload waits", async () => {
  const t = await publishedTrack({ mode: "open" });
  // Version 2, an mp3, is uploaded but not processed: the original* columns now describe it.
  const mp3 = originalFile(t.id, 2, "mp3");
  await mkdir(dirname(mp3), { recursive: true });
  await writeFile(mp3, "not live yet");
  await getDb().update(tracks)
    .set({ version: 2, originalName: "b.mp3", originalExt: "mp3", originalSize: 12, processing: "pending" })
    .where(eq(tracks.id, t.id));
  const res = await file(t.id, await downloadLink(t.id));
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("audio/wav");
  expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="Late night \(kapas\)\.wav";/);
  expect(Buffer.from(await res.arrayBuffer())).toEqual(await readFile(originalFile(t.id, 1, "wav")));
});

// Next answers HEAD with the GET handler and never reads the body; a visitor can leave mid-download.
test.runIf(existsSync("/proc/self/fd"))("unread or abandoned bodies hold no file open, and HEAD counts no download", async () => {
  const t = await publishedTrack({ mode: "open" });
  const openFiles = () => readdirSync("/proc/self/fd").length;
  const link = await downloadLink(t.id);
  const before = openFiles();
  for (let i = 0; i < 20; i++) {
    await hqGET(req(`/api/cx/${t.id}/hq`, {}, { method: "HEAD" }), params({ id: t.id }));
    await fileGET(req(`/api/cx/${t.id}/file${link}`, {}, { method: "HEAD" }), params({ id: t.id }));
    const reader = (await hqGET(req(`/api/cx/${t.id}/hq`), params({ id: t.id }))).body!.getReader();
    expect((await reader.read()).done).toBe(false);
    await reader.cancel();
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(openFiles() - before).toBeLessThan(5);
  expect((await getTrack(t.id))?.downloads).toBe(0);
});

test("plays are counted for published tracks only", async () => {
  const t = await publishedTrack({ mode: "stream_only" });
  const draft = await processedTrack("Draft");
  for (const id of [t.id, draft.id, randomUUID(), "nope"]) {
    expect((await playPOST(req(`/api/cx/${id}/play`, {}, { method: "POST" }), params({ id }))).status).toBe(204);
  }
  expect((await getTrack(t.id))?.plays).toBe(1);
  expect((await getTrack(draft.id))?.plays).toBe(0);
});
