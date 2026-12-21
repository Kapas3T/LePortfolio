import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, fetchUserId } from "@/lib/auth/discord";
import { createSession, sessionCookie } from "@/lib/auth/session";
import { env } from "@/lib/server/env";

const STATE_COOKIE = "cx_oauth_state";

/** Equal-length values only, compared in constant time. */
function sameState(a: string | undefined, b: string | null): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Every outcome goes through here, so the state cookie is always cleared. */
function finish(path: string, session?: { token: string; expiresAt: Date }) {
  const res = NextResponse.redirect(new URL(path, env.publicUrl));
  res.cookies.set({ name: STATE_COOKIE, value: "", path: "/api/auth/discord", maxAge: 0 });
  if (session) res.cookies.set(sessionCookie(session.token, session.expiresAt));
  res.headers.set("cache-control", "no-store");
  return res;
}

/** Discord sends the visitor back here: only the admin's account gets a session. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (!sameState(request.cookies.get(STATE_COOKIE)?.value, params.get("state"))) {
    return finish("/admin/login?error=state");
  }
  try {
    const code = params.get("code");
    if (!code) return finish("/admin/login?error=failed");
    let adminId: string;
    try {
      adminId = env.adminDiscordId;
    } catch {
      console.error("Admin login refused: ADMIN_DISCORD_ID is not set");
      return finish("/admin/login?error=failed");
    }
    const userId = await fetchUserId(await exchangeCode(code));
    if (userId !== adminId) return finish("/admin/login?error=denied");
    return finish("/admin", await createSession(userId));
  } catch (error) {
    // Only the message: Discord's answers and our requests can hold tokens and codes.
    console.error("Admin login failed:", error instanceof Error ? error.message : "unknown error");
    return finish("/admin/login?error=failed");
  }
}
