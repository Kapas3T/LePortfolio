import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
  type BaseMessageOptions,
} from "discord.js";
import type { DownloadMode, InternalTrack } from "./types.js";

const COLOR = 0x2340ff;

const MODES: { value: DownloadMode; label: string; description: string }[] = [
  { value: "stream_only", label: "Stream only", description: "Lower quality, no download" },
  { value: "code", label: "Download with code", description: "4-digit code" },
  { value: "open", label: "Free download", description: "Best quality" },
];

const ACTIONS = ["publish", "unpublish", "infos", "refresh", "delete", "delete-confirm", "mode", "infos-modal"] as const;
export type CardAction = (typeof ACTIONS)[number];

export function parseCustomId(id: string): { action: CardAction; trackId: string } | null {
  const [prefix, action, ...rest] = id.split(":");
  const trackId = rest.join(":");
  if (prefix !== "cx" || !trackId || !(ACTIONS as readonly string[]).includes(action)) return null;
  return { action: action as CardAction, trackId };
}

const embed = (title: string, description: string) =>
  new EmbedBuilder().setColor(COLOR).setTitle(title).setDescription(description);

export const receivingCard = (filename: string): BaseMessageOptions => ({
  embeds: [embed("Receiving…", filename)],
  components: [],
});

export const deletedCard = (title: string): BaseMessageOptions => ({
  embeds: [embed("Deleted", title)],
  components: [],
});

export const uploadFailedCard = (filename: string, message: string): BaseMessageOptions => ({
  embeds: [embed("Upload failed", `${filename}\n${message}`)],
  components: [],
});

function duration(ms: number | null): string {
  const total = Math.floor((ms ?? 0) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function modeText(track: InternalTrack): string {
  const label = MODES.find((m) => m.value === track.downloadMode)!.label;
  return track.downloadMode === "code" && track.downloadCode ? `${label}: ${track.downloadCode}` : label;
}

export function trackCard(track: InternalTrack, image?: Buffer): BaseMessageOptions {
  const { processing, processingError } = track;
  const interrupted = processing === "pending" && !!processingError;
  const busy = processing === "pending" || processing === "processing";
  const failed = processing === "failed";

  const size = (track.original.size / 1024 / 1024).toFixed(1);
  const lines = [
    `${duration(track.durationMs)} · ${track.original.ext.toUpperCase()} · ${size} MB`,
    track.status === "published" ? "Published" : "Draft",
    modeText(track),
  ];
  if (track.status === "published") lines.push(track.publicUrl);
  if (interrupted) lines.push("Interrupted — will retry");
  else if (busy) lines.push("Processing…");
  else if (failed) lines.push(`Failed: ${processingError ?? "unknown error"}`);

  const card = embed(track.title, lines.join("\n"));
  const files: AttachmentBuilder[] = [];
  if (image) {
    card.setImage("attachment://card.png");
    files.push(new AttachmentBuilder(image, { name: "card.png" }));
  }

  // Refresh and Delete stay usable in every state, so a card is never a dead end. The rest needs a live version:
  // with one, a new file being processed (or failed) doesn't stop the track from being managed.
  const locked = track.liveVersion == null;
  const published = track.status === "published";
  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`cx:${published ? "unpublish" : "publish"}:${track.id}`)
      .setLabel(published ? "Unpublish" : "Publish")
      .setStyle(published ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(locked),
    new ButtonBuilder().setCustomId(`cx:infos:${track.id}`).setLabel("Infos").setStyle(ButtonStyle.Secondary).setDisabled(locked),
    new ButtonBuilder().setCustomId(`cx:refresh:${track.id}`).setLabel("Refresh").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`cx:delete:${track.id}`).setLabel("Delete").setStyle(ButtonStyle.Danger),
  );
  const select = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`cx:mode:${track.id}`)
      .setPlaceholder("Download mode")
      .setDisabled(locked)
      .addOptions(MODES.map((m) => ({ ...m, default: m.value === track.downloadMode }))),
  );

  return { embeds: [card], components: [buttons, select], files };
}
