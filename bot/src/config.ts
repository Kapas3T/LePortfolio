export interface Config {
  token: string;
  channelId: string;
  adminId: string;
  siteUrl: string;
  internalToken: string;
}

const VARIABLES = [
  ["token", "DISCORD_BOT_TOKEN"],
  ["channelId", "CX_CHANNEL_ID"],
  ["adminId", "ADMIN_DISCORD_ID"],
  ["siteUrl", "SITE_INTERNAL_URL"],
  ["internalToken", "INTERNAL_API_TOKEN"],
] as const;

/** Reads the settings from the environment. Errors name the missing variables, never a value. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const missing: string[] = [];
  const config = {} as Config;
  for (const [field, name] of VARIABLES) {
    const value = env[name]?.trim();
    if (value) config[field] = value;
    else missing.push(name);
  }
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  return config;
}
