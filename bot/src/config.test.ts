import { expect, test } from "vitest";
import { loadConfig } from "./config";

test("missing settings are all named, and no value is printed", () => {
  expect(() => loadConfig({ DISCORD_BOT_TOKEN: "secret-value" })).toThrow(/CX_CHANNEL_ID.*ADMIN_DISCORD_ID.*SITE_INTERNAL_URL.*INTERNAL_API_TOKEN/s);
  try { loadConfig({ DISCORD_BOT_TOKEN: "secret-value" }); } catch (e) { expect(String(e)).not.toContain("secret-value"); }
});

test("a full environment gives the config", () => {
  expect(loadConfig({
    DISCORD_BOT_TOKEN: "t", CX_CHANNEL_ID: "c", ADMIN_DISCORD_ID: "a", SITE_INTERNAL_URL: "http://site", INTERNAL_API_TOKEN: "i",
  })).toEqual({ token: "t", channelId: "c", adminId: "a", siteUrl: "http://site", internalToken: "i" });
});
