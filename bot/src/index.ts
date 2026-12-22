import { Client, Events, GatewayIntentBits } from "discord.js";
import { loadConfig, type Config } from "./config.js";
import { handleInteraction, handleMessage, type Deps } from "./handlers.js";
import { SiteClient } from "./site.js";

const describe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A Discord download that stalls fails after this long (body included), so the upload can be tried again. */
const DOWNLOAD_TIMEOUT_MS = 600_000;

let config: Config;
try {
  config = loadConfig(process.env);
} catch (e) {
  // The message names the missing variables, never a value.
  console.error(describe(e));
  process.exit(1);
}

const deps: Deps = {
  site: new SiteClient(config.siteUrl, config.internalToken),
  config,
  async download(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!res.ok || !res.body) throw new Error(`Discord answered ${res.status} for the file.`);
    return res.body;
  },
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.once(Events.ClientReady, (ready) => console.log(`Ready as ${ready.user.tag}`));

client.on(Events.MessageCreate, (message) => {
  handleMessage(message, deps).catch((e) => console.error(`message ${message.id} failed: ${describe(e)}`));
});

client.on(Events.InteractionCreate, (interaction) => {
  if (!interaction.isButton() && !interaction.isStringSelectMenu() && !interaction.isModalSubmit()) return;
  handleInteraction(interaction, deps).catch((e) => console.error(`${interaction.customId} failed: ${describe(e)}`));
});

// Error objects from discord.js can carry request URLs with interaction tokens: log messages only.
client.on(Events.Error, (e) => console.error(`Discord client error: ${describe(e)}`));

async function stop(signal: string) {
  console.log(`${signal}: stopping`);
  try {
    await client.destroy();
  } catch (e) {
    // Stopping was asked for: a connection that won't close cleanly is not a crash.
    console.error(`Couldn't close the Discord connection: ${describe(e)}`);
  }
  process.exit(0);
}
process.once("SIGTERM", () => void stop("SIGTERM"));
process.once("SIGINT", () => void stop("SIGINT"));

client.login(config.token).catch((e) => {
  console.error(`Couldn't log in to Discord: ${describe(e)}`);
  process.exit(1);
});
