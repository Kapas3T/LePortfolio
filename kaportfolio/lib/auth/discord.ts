import { env } from "@/lib/server/env";

type Fetch = typeof fetch;

const DISCORD_TIMEOUT_MS = 10_000;

const callbackUrl = () => `${env.publicUrl}/api/auth/discord/callback`;

/** Discord's consent page; it only asks for the account's identity. */
export function authorizeUrl(state: string): string {
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: env.discordClientId,
    scope: "identify",
    redirect_uri: callbackUrl(),
    state,
    prompt: "none",
  }).toString();
  return url.toString();
}

/** A failed answer or one without the field we need throws; nothing here is logged (it holds secrets). */
async function jsonField(res: Response, field: string): Promise<string> {
  if (!res.ok) throw new Error(`Discord answered ${res.status}`);
  // A JSON.parse error would quote part of the body, which can hold a token: use a fixed message.
  const body: unknown = await res.json().catch(() => { throw new Error("Discord answer isn't JSON"); });
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[field] : undefined;
  if (typeof value !== "string" || !value) throw new Error(`Discord answer has no ${field}`);
  return value;
}

export async function exchangeCode(code: string, fetchImpl: Fetch = fetch): Promise<string> {
  const res = await fetchImpl("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(),
      client_id: env.discordClientId,
      client_secret: env.discordClientSecret,
    }),
  });
  return jsonField(res, "access_token");
}

export async function fetchUserId(accessToken: string, fetchImpl: Fetch = fetch): Promise<string> {
  const res = await fetchImpl("https://discord.com/api/users/@me", {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
  });
  return jsonField(res, "id");
}
