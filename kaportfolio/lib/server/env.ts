import path from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  get databaseUrl() { return required("DATABASE_URL"); },
  get mediaDir() { return path.resolve(/*turbopackIgnore: true*/ process.env.MEDIA_DIR || "media"); },
  /** Without a trailing slash: links are built as `${publicUrl}/…`. */
  get publicUrl() { return (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, ""); },
  get signingSecret() {
    const value = required("MEDIA_SIGNING_SECRET");
    if (value.length < 32) throw new Error("MEDIA_SIGNING_SECRET must be at least 32 characters");
    return value;
  },
  get internalToken() { return required("INTERNAL_API_TOKEN"); },
  get discordClientId() { return required("DISCORD_CLIENT_ID"); },
  get discordClientSecret() { return required("DISCORD_CLIENT_SECRET"); },
  get adminDiscordId() { return required("ADMIN_DISCORD_ID"); },
  get isProduction() { return process.env.NODE_ENV === "production"; },
};
