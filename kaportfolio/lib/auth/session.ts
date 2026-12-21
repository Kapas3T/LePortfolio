import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { sessions } from "@/lib/db/schema";
import { env } from "@/lib/server/env";

export const SESSION_COOKIE = "cx_session";
const SESSION_MS = 30 * 86_400_000;

/** Only this hash is stored: a copy of the database can't be replayed as a login. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(discordUserId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await getDb().insert(sessions).values({ id: hashToken(token), discordUserId, expiresAt });
  return { token, expiresAt };
}

/** The session behind a cookie value; an expired one is deleted and refused. */
export async function readSession(token: string | undefined): Promise<{ discordUserId: string } | null> {
  if (!token) return null;
  const id = hashToken(token);
  const [row] = await getDb().select().from(sessions).where(eq(sessions.id, id)).limit(1);
  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) {
    await getDb().delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  // A session belongs to the admin of today: changing ADMIN_DISCORD_ID revokes the old account's sessions.
  // An unset or empty id means nobody is admin.
  const adminId = process.env.ADMIN_DISCORD_ID;
  if (!adminId || row.discordUserId !== adminId) return null;
  return { discordUserId: row.discordUserId };
}

export function sessionCookie(token: string, expiresAt: Date) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.isProduction,
    path: "/",
    expires: expiresAt,
  };
}

/** Reads the request's cookies: only call it where the page or route is rendered per request. */
export async function getSession(): Promise<{ discordUserId: string } | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requireAdmin(): Promise<{ discordUserId: string }> {
  const session = await getSession();
  if (!session) redirect("/admin/login");
  return session;
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await getDb().delete(sessions).where(eq(sessions.id, hashToken(token)));
  store.delete(SESSION_COOKIE);
}
