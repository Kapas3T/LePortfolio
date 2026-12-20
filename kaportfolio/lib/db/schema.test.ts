import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { tracks } from "@/lib/db/schema";

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => { await getDb().execute(sql`truncate tracks, sessions`); });
afterAll(closeDb);

test("a new track starts as a processing draft without a live version", async () => {
  const [t] = await getDb().insert(tracks).values({ slug: "a", title: "A", originalName: "a.wav", originalExt: "wav", originalSize: 1, originalMime: "audio/wav" }).returning();
  expect(t).toMatchObject({ status: "draft", downloadMode: "stream_only", processing: "pending", version: 1, liveVersion: null, plays: 0 });
});

test("slugs are unique", async () => {
  const row = { slug: "same", title: "x", originalName: "x.wav", originalExt: "wav", originalSize: 1, originalMime: "audio/wav" };
  await getDb().insert(tracks).values(row);
  await expect(getDb().insert(tracks).values({ ...row, title: "y" })).rejects.toThrow();
});
