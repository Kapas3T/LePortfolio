import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { whenIdle } from "@/lib/cx/queue";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { makeTone, resetMedia, tmp } from "@/test/fixtures";
import { GET, POST } from "./tracks/route";
import { DELETE, GET as GET_ONE, PATCH } from "./tracks/[id]/route";
import { POST as COVER } from "./tracks/[id]/cover/route";
import { POST as VERSION } from "./tracks/[id]/version/route";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), revalidateTag: vi.fn() }));

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => {
  await getDb().execute(sql`truncate tracks, sessions`);
  await resetMedia();
});
afterEach(whenIdle);
afterAll(closeDb);

const internal = (url: string, init: RequestInit = {}, headers: Record<string, string> = {}) =>
  new Request(url, { ...init, headers: { authorization: `Bearer ${process.env.INTERNAL_API_TOKEN}`, ...headers } });

const upload = async (file: string, headers: Record<string, string> = {}) =>
  internal("http://web/api/internal/tracks", { method: "POST", body: await readFile(await makeTone(tmp("a.wav"), 2, "wav")) },
    { "x-filename": encodeURIComponent(file), "x-mime": "audio/wav", ...headers });

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (id: string, body: unknown) =>
  PATCH(internal(`http://web/api/internal/tracks/${id}`, { method: "PATCH", body: typeof body === "string" ? body : JSON.stringify(body) }), ctx(id));

async function created(headers: Record<string, string> = {}) {
  const res = await POST(await upload("a.wav", headers));
  expect(res.status).toBe(201);
  return res.json();
}

test("the bot creates a track with an accented title and finds it again by its card message", async () => {
  const res = await POST(await upload("été.wav", { "x-title": encodeURIComponent("Été 2026"), "x-bpm": "140", "x-key": "Fm", "x-discord-channel-id": "c1", "x-discord-message-id": "m1" }));
  expect(res.status).toBe(201);
  const t = await res.json();
  expect(t).toMatchObject({ title: "Été 2026", slug: "ete-2026", bpm: 140, key: "Fm", status: "draft", discordMessageId: "m1" });
  expect(t.original.name).toBe("été.wav");
  const found = await GET(internal("http://web/api/internal/tracks?discordMessageId=m1"));
  expect((await found.json()).id).toBe(t.id);
  const missing = await GET(internal("http://web/api/internal/tracks?discordMessageId=nope"));
  expect(missing.status).toBe(404);
  expect(await missing.json()).toMatchObject({ error: "not_found" });
});

test("a malformed header encoding, a missing file name or body, and a bad BPM are 400", async () => {
  for (const headers of [{ "x-filename": "%E0%A4%A" }, { "x-title": "%E0%A4%A" }, { "x-bpm": "999" }] as Record<string, string>[]) {
    const res = await POST(await upload("a.wav", headers));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid");
  }
  const noName = await POST(internal("http://web/api/internal/tracks", { method: "POST", body: new Uint8Array([1]) }));
  expect(noName.status).toBe(400);
  const noBody = await POST(internal("http://web/api/internal/tracks", { method: "POST" }, { "x-filename": "a.wav" }));
  expect(noBody.status).toBe(400);
  expect((await noBody.json()).error).toBe("invalid");
});

test("PATCH publishes once processed and returns the public link", async () => {
  const t = await created();
  await whenIdle();
  const res = await patch(t.id, { status: "published" });
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ status: "published", publicUrl: `http://localhost:3000/cx/${t.slug}` });
});

test("PATCH reports invalid input with a readable message", async () => {
  const t = await created();
  const res = await patch(t.id, { bpm: 999 });
  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.error).toBe("invalid");
  expect(body.message).toMatch(/BPM/);
  expect((await patch(t.id, "{nope")).status).toBe(400);
  expect((await patch(t.id, "[1]")).status).toBe(400);
});

test("PATCH ignores keys that are not part of the patch", async () => {
  const t = await created();
  const res = await patch(t.id, { title: "Renamed", plays: 99, id: "x" });
  expect(await res.json()).toMatchObject({ title: "Renamed", plays: 0, id: t.id });
});

test("a reply with a new file creates version 2 on the same track", async () => {
  const t = await created();
  await whenIdle();
  const req = internal(`http://web/api/internal/tracks/${t.id}/version`, { method: "POST", body: await readFile(await makeTone(tmp("b.wav"), 2, "wav")) },
    { "x-filename": "b.wav", "x-mime": "audio/wav" });
  const res = await VERSION(req, ctx(t.id));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ id: t.id, version: 2, processing: "pending", liveVersion: 1 });
});

test("a cover image is attached, a non-image is refused", async () => {
  const t = await created();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const cover = (file: string, mime: string, body: Blob) =>
    COVER(internal(`http://web/api/internal/tracks/${t.id}/cover`, { method: "POST", body }, { "x-filename": file, "x-mime": mime }), ctx(t.id));
  const ok = await cover("cover.png", "image/png", new Blob([png]));
  expect(ok.status).toBe(200);
  expect((await ok.json()).hasCover).toBe(true);
  const bad = await cover("notes.txt", "text/plain", new Blob(["hello"]));
  expect(bad.status).toBe(400);
  expect((await bad.json()).error).toBe("invalid");
});

test("DELETE removes the track; GET afterwards is 404", async () => {
  const t = await created();
  const url = `http://web/api/internal/tracks/${t.id}`;
  const res = await DELETE(internal(url, { method: "DELETE" }), ctx(t.id));
  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
  expect((await GET_ONE(internal(url), ctx(t.id))).status).toBe(404);
  expect((await GET_ONE(internal("http://web/api/internal/tracks/not-a-uuid"), ctx("not-a-uuid"))).status).toBe(404);
});

test("every route refuses requests without the token or from Cloudflare", async () => {
  const id = "00000000-0000-4000-8000-000000000000";
  const handlers: [string, (r: Request) => Promise<Response>][] = [
    ["GET", GET], ["POST", POST],
    ["GET", (r) => GET_ONE(r, ctx(id))], ["PATCH", (r) => PATCH(r, ctx(id))], ["DELETE", (r) => DELETE(r, ctx(id))],
    ["POST", (r) => VERSION(r, ctx(id))], ["POST", (r) => COVER(r, ctx(id))],
  ];
  for (const [method, handler] of handlers) {
    const url = "http://web/api/internal/tracks";
    expect((await handler(new Request(url, { method }))).status).toBe(401);
    expect((await handler(new Request(url, { method, headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    const viaCloudflare = internal(url, { method }, { "cf-connecting-ip": "1.2.3.4" });
    expect((await handler(viaCloudflare)).status).toBe(403);
  }
});
