import { randomBytes } from "node:crypto";
import { connection, NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/auth/discord";
import { env } from "@/lib/server/env";

/** Sends the visitor to Discord with a one-time state that only the callback gets back. */
export async function GET() {
  await connection(); // or `next build`, which has no ADMIN_DISCORD_ID, would freeze the "setup" answer below into the site
  // No admin configured: no account could get in, so say so rather than round-trip through Discord.
  if (!process.env.ADMIN_DISCORD_ID) {
    const res = NextResponse.redirect(new URL("/admin/login?error=setup", env.publicUrl));
    res.headers.set("cache-control", "no-store");
    return res;
  }
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set({
    name: "cx_oauth_state",
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction,
    path: "/api/auth/discord",
    maxAge: 600,
  });
  res.headers.set("cache-control", "no-store");
  return res;
}
