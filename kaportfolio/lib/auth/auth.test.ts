import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { GET as startGET } from "@/app/api/auth/discord/route";
import { GET as callbackGET } from "@/app/api/auth/discord/callback/route";
import { closeDb, getDb } from "@/lib/db";
import { runMigrations } from "@/lib/db/migrate";
import { sessions } from "@/lib/db/schema";
import { authorizeUrl, exchangeCode, fetchUserId } from "./discord";
import { createSession, hashToken, readSession } from "./session";

const ADMIN = "111111111111111111";

beforeAll(async () => { await runMigrations(); });
beforeEach(async () => { await getDb().execute(sql`truncate sessions`); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
afterAll(closeDb);

/** Discord answers: the token endpoint gives a token, users/@me gives `userId`. */
function stubDiscord(userId: string, { tokenStatus = 200 }: { tokenStatus?: number } = {}) {
  const fetchMock = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.endsWith("/oauth2/token")) {
      return tokenStatus === 200 ? Response.json({ access_token: "t" }) : new Response("nope", { status: tokenStatus });
    }
    if (u.endsWith("/users/@me")) return Response.json({ id: userId });
    return new Response("?", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const callback = (query: string, cookie?: string) =>
  callbackGET(new NextRequest(`http://localhost:3000/api/auth/discord/callback${query}`, { headers: cookie ? { cookie } : {} }));
const setCookie = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));

test("a session token is stored only as its hash and lasts 30 days", async () => {
  const { token, expiresAt } = await createSession(ADMIN);
  const rows = await getDb().select().from(sessions);
  expect(rows[0].id).toBe(hashToken(token));
  expect(rows[0].id).not.toBe(token);
  expect(token).toMatch(/^[\w-]{43}$/);
  expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(29.9 * 86_400_000);
  expect(await readSession(token)).toEqual({ discordUserId: ADMIN });
  expect(await readSession("forged")).toBeNull();
  expect(await readSession(undefined)).toBeNull();
});

test("an expired session is refused and removed", async () => {
  const { token } = await createSession(ADMIN);
  await getDb().update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, hashToken(token)));
  expect(await readSession(token)).toBeNull();
  expect(await getDb().select().from(sessions)).toHaveLength(0);
});

test("the authorize URL asks only for the identity, with the state and the callback", () => {
  const u = new URL(authorizeUrl("abc"));
  expect(u.origin + u.pathname).toBe("https://discord.com/oauth2/authorize");
  expect(Object.fromEntries(u.searchParams)).toMatchObject({
    response_type: "code", scope: "identify", state: "abc", prompt: "none",
    client_id: "222222222222222222", redirect_uri: "http://localhost:3000/api/auth/discord/callback",
  });
});

test("starting the login sets a short-lived state cookie sent only to the callback", async () => {
  const res = await startGET();
  expect(res.status).toBe(307);
  const state = new URL(res.headers.get("location")!).searchParams.get("state")!;
  const cookie = setCookie(res, "cx_oauth_state")!;
  expect(cookie).toContain(`cx_oauth_state=${state}`);
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=lax/i);
  expect(cookie).toMatch(/Max-Age=600/i);
  expect(cookie).toContain("Path=/api/auth/discord");
});

test("Discord answers that aren't a clean success are failures", async () => {
  await expect(exchangeCode("c", async () => new Response("no", { status: 400 }))).rejects.toThrow();
  await expect(exchangeCode("c", async () => new Response("<html>", { status: 200 }))).rejects.toThrow();
  await expect(exchangeCode("c", async () => Response.json({}))).rejects.toThrow();
  await expect(fetchUserId("t", async () => new Response("no", { status: 401 }))).rejects.toThrow();
  await expect(fetchUserId("t", async () => Response.json({ id: 5 }))).rejects.toThrow();
  expect(await fetchUserId("t", async () => Response.json({ id: ADMIN }))).toBe(ADMIN);
});

test("the callback logs in the admin and clears the state cookie", async () => {
  stubDiscord(ADMIN);
  const res = await callback("?code=c&state=a", "cx_oauth_state=a");
  expect(res.headers.get("location")).toBe("http://localhost:3000/admin");
  const cookie = setCookie(res, "cx_session")!;
  const token = /cx_session=([^;]+)/.exec(cookie)![1];
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=lax/i);
  expect(cookie).toContain("Path=/;");
  expect(await readSession(token)).toEqual({ discordUserId: ADMIN });
  expect(setCookie(res, "cx_oauth_state")).toMatch(/Max-Age=0/i);
});

test("the callback refuses another account without a session", async () => {
  stubDiscord("999999999999999999");
  const res = await callback("?code=c&state=a", "cx_oauth_state=a");
  expect(res.headers.get("location")).toBe("http://localhost:3000/admin/login?error=denied");
  expect(setCookie(res, "cx_session")).toBeUndefined();
  expect(setCookie(res, "cx_oauth_state")).toMatch(/Max-Age=0/i);
  expect(await getDb().select().from(sessions)).toHaveLength(0);
});

test("the callback checks the state before asking Discord anything", async () => {
  const fetchMock = stubDiscord(ADMIN);
  for (const [query, cookie] of [
    ["?code=c&state=b", "cx_oauth_state=a"],
    ["?code=c&state=aa", "cx_oauth_state=a"],
    ["?code=c", "cx_oauth_state=a"],
    ["?code=c&state=a", undefined],
  ] as const) {
    const res = await callback(query, cookie);
    expect(res.headers.get("location")).toBe("http://localhost:3000/admin/login?error=state");
    expect(setCookie(res, "cx_session")).toBeUndefined();
    expect(setCookie(res, "cx_oauth_state")).toMatch(/Max-Age=0/i);
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test("any Discord failure, a missing code or an unset admin id gives error=failed and no session", async () => {
  const failed = "http://localhost:3000/admin/login?error=failed";
  stubDiscord(ADMIN, { tokenStatus: 500 });
  let res = await callback("?code=c&state=a", "cx_oauth_state=a");
  expect(res.headers.get("location")).toBe(failed);
  expect(setCookie(res, "cx_oauth_state")).toMatch(/Max-Age=0/i);

  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
  res = await callback("?code=c&state=a", "cx_oauth_state=a");
  expect(res.headers.get("location")).toBe(failed);

  stubDiscord(ADMIN);
  res = await callback("?error=access_denied&state=a", "cx_oauth_state=a");
  expect(res.headers.get("location")).toBe(failed);

  // An empty admin id never matches anything, not even an empty Discord id.
  vi.stubEnv("ADMIN_DISCORD_ID", "");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  res = await callback("?code=c&state=a", "cx_oauth_state=a");
  expect(res.headers.get("location")).toBe(failed);
  expect(log.mock.calls.flat().join(" ")).toContain("ADMIN_DISCORD_ID");
  expect(setCookie(res, "cx_session")).toBeUndefined();
  expect(await getDb().select().from(sessions)).toHaveLength(0);
});
