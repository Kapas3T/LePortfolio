import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/auth/discord";
import { env } from "@/lib/server/env";

/** Sends the visitor to Discord with a one-time state that only the callback gets back. */
export async function GET() {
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
