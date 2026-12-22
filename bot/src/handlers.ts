import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type BaseMessageOptions,
  type InteractionDeferReplyOptions,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
  type InteractionUpdateOptions,
  type MessageEditOptions,
  type MessageReplyOptions,
} from "discord.js";
import { deletedCard, parseCustomId, receivingCard, trackCard, uploadFailedCard } from "./card.js";
import type { Config } from "./config.js";
import { isAudio, isImage } from "./files.js";
import { fitTitle, parseCaption, titleFromFilename, type Caption } from "./parse.js";
import { ProcessingTimeout, TrackGone, waitForProcessing } from "./poll.js";
import { SiteError, withRetries, type SiteClient } from "./site.js";
import type { DownloadMode, InternalTrack, TrackPatch } from "./types.js";

export type SiteApi = Pick<
  SiteClient,
  "createTrack" | "findByMessage" | "getTrack" | "patchTrack" | "addVersion" | "setCover" | "deleteTrack" | "cardImage"
>;

export interface Deps {
  site: SiteApi;
  config: Config;
  download: (url: string) => Promise<ReadableStream<Uint8Array>>;
  sleep: (ms: number) => Promise<void>;
}

// The parts of discord.js objects the handlers touch, so tests can pass fakes.

interface AttachmentLike {
  name: string;
  contentType: string | null;
  url: string;
}

/** A message the bot sent and can edit: a card. */
export interface CardLike {
  id: string;
  channelId: string;
  edit(options: MessageEditOptions): Promise<unknown>;
}

export interface MessageLike {
  channelId: string;
  content: string;
  author: { id: string; bot: boolean };
  attachments: { values(): Iterable<AttachmentLike> };
  reference: { messageId?: string } | null;
  reply(options: MessageReplyOptions): Promise<CardLike>;
  fetchReference(): Promise<CardLike>;
}

/** A button, select menu or modal submit. */
export interface InteractionLike {
  customId: string;
  user: { id: string };
  values?: string[];
  fields?: { getTextInputValue(customId: string): string };
  /** The message holding the component; for a modal, the card it was opened from. */
  message: (CardLike & { embeds: { title: string | null }[] }) | null;
  channel: { messages: { fetch(id: string): Promise<CardLike> } } | null;
  reply(options: InteractionReplyOptions): Promise<unknown>;
  deferUpdate(): Promise<unknown>;
  deferReply(options: InteractionDeferReplyOptions): Promise<unknown>;
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
  followUp(options: InteractionReplyOptions): Promise<unknown>;
  /** Buttons and select menus only: a modal submit can't open another modal. */
  showModal?(modal: ModalBuilder): Promise<unknown>;
  update?(options: InteractionUpdateOptions): Promise<unknown>;
}

const EPHEMERAL = MessageFlags.Ephemeral;
const NO_PING = { repliedUser: false };
const TIMEOUT_NOTE = "Still processing after 10 minutes. Check the admin.";
/** showModal must be Discord's first answer, within 3 s: the prefill gets 2 s of that. */
const INFOS_BUDGET_MS = 2000;

const log = (line: string) => console.log(line);

/** One line for logs and replies: the message (and its cause for network errors), never the error object. */
function reason(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  return e.cause instanceof Error ? `${e.message} (${e.cause.message})` : e.message;
}

/** Ends a reason with a full stop unless it has one: "The site answered 502." stays as is. */
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

const isGone = (e: unknown) => e instanceof SiteError && e.status === 404;
const meta = (file: AttachmentLike) => ({ filename: file.name, mime: file.contentType });
const notes = (...lines: (string | undefined)[]) => lines.filter(Boolean).join("\n");

/** A card without the track image: drops the old attachment and any note. */
const plain = (card: BaseMessageOptions) => ({ content: "", files: [], ...card });

/** The track's card with its image; a card the site can't draw is shown without one. */
async function cardFor(track: InternalTrack, deps: Deps, note?: string) {
  let image: Buffer | undefined;
  try {
    image = await deps.site.cardImage(track.id);
  } catch (e) {
    log(`no card image for ${track.id}: ${reason(e)}`);
  }
  return { content: note ?? "", ...trackCard(track, image) };
}

async function safeEdit(card: CardLike, options: MessageEditOptions): Promise<void> {
  try {
    await card.edit(options);
  } catch (e) {
    log(`couldn't edit card ${card.id}: ${reason(e)}`);
  }
}

/** Streams a Discord attachment to the site. Every try downloads it again: a body can be read once. */
async function sendFile<T>(file: AttachmentLike, deps: Deps, send: (body: ReadableStream<Uint8Array>) => Promise<T>): Promise<T> {
  let tries = 0;
  try {
    return await withRetries(async () => {
      tries++;
      return send(await deps.download(file.url));
    }, undefined, deps.sleep);
  } catch (e) {
    log(`upload of ${file.name} failed after ${tries} ${tries === 1 ? "try" : "tries"}: ${reason(e)}`);
    throw e;
  }
}

/** Waits for the site to process the track, then leaves the card in a state that matches it. */
async function followProcessing(card: CardLike, track: InternalTrack, deps: Deps, note?: string): Promise<void> {
  try {
    const done = await waitForProcessing(deps.site, track.id, { sleep: deps.sleep });
    log(done.processing === "ready" ? `processed ${track.id}` : `processing failed for ${track.id}: ${done.processingError}`);
    await safeEdit(card, await cardFor(done, deps, note));
  } catch (e) {
    if (e instanceof ProcessingTimeout) {
      // The site keeps processing it (or retries at restart): nothing is lost.
      log(`still processing ${track.id} after 10 minutes`);
      await safeEdit(card, await cardFor(e.track, deps, notes(note, TIMEOUT_NOTE)));
    } else if (e instanceof TrackGone) {
      log(`${track.id} was deleted while processing`);
      await safeEdit(card, plain(deletedCard(track.title)));
    } else {
      log(`lost track of ${track.id}: ${reason(e)}`);
      await safeEdit(card, await cardFor(track, deps, notes(note, `Lost contact with the site: ${sentence(reason(e))} Check the admin.`)));
    }
  }
}

export async function handleMessage(message: MessageLike, deps: Deps): Promise<void> {
  const { channelId, adminId } = deps.config;
  if (message.author.bot || message.author.id !== adminId || message.channelId !== channelId) return;

  const files = [...message.attachments.values()];
  const audio = files.filter(isAudio);
  const images = files.filter((f) => isImage(f) && !isAudio(f));
  if (audio.length === 0 && images.length === 0) return;

  try {
    const cardId = message.reference?.messageId;
    const track = cardId ? await withRetries(() => deps.site.findByMessage(cardId), undefined, deps.sleep) : null;
    if (track && audio.length <= 1) return await updateFromReply(message, track, audio[0], images[0], deps);
    if (audio.length > 0) await uploadNewTracks(message, audio, images, deps);
  } catch (e) {
    // Only steps before any upload can land here.
    log(`couldn't handle a message: ${reason(e)}`);
    await message
      .reply({ content: `Couldn't handle this message: ${sentence(reason(e))} Nothing was uploaded: post it again.`, allowedMentions: NO_PING })
      .catch((err) => log(`couldn't answer the message: ${reason(err)}`));
  }
}

/** Each audio file gets its own card and track. The caption only names a single file. */
async function uploadNewTracks(message: MessageLike, audio: AttachmentLike[], images: AttachmentLike[], deps: Deps): Promise<void> {
  const caption: Caption | null = audio.length === 1 ? parseCaption(message.content) : null;
  const cover = audio.length === 1 ? images[0] : undefined;

  const cards: CardLike[] = [];
  try {
    for (const file of audio) cards.push(await message.reply({ ...receivingCard(file.name), allowedMentions: NO_PING }));
  } catch (e) {
    const why = "Not uploaded: Discord refused a card. Post the file again.";
    await Promise.all(cards.map((card, i) => safeEdit(card, plain(uploadFailedCard(audio[i].name, why)))));
    throw e;
  }

  const follows: Promise<void>[] = [];
  for (const [i, file] of audio.entries()) {
    const card = cards[i];
    let track: InternalTrack;
    try {
      track = await sendFile(file, deps, (body) =>
        deps.site.createTrack(body, {
          ...meta(file),
          title: fitTitle(caption?.title ?? titleFromFilename(file.name)),
          bpm: caption?.bpm ?? null,
          key: caption?.key ?? null,
          channelId: card.channelId,
          messageId: card.id,
        }),
      );
    } catch (e) {
      await safeEdit(card, plain(uploadFailedCard(file.name, reason(e))));
      continue;
    }
    log(`created track ${track.id}`);

    let note: string | undefined;
    if (cover) {
      const id = track.id;
      try {
        track = await sendFile(cover, deps, (body) => deps.site.setCover(id, body, meta(cover)));
        log(`set the cover of ${id}`);
      } catch (e) {
        note = `Cover not set: ${sentence(reason(e))}`;
      }
    }
    await safeEdit(card, await cardFor(track, deps, note));
    follows.push(followProcessing(card, track, deps, note));
  }
  await Promise.all(follows);
}

/** A reply to a card: an audio file is a new version, an image a new cover. The card is refreshed. */
async function updateFromReply(
  message: MessageLike,
  track: InternalTrack,
  file: AttachmentLike | undefined,
  image: AttachmentLike | undefined,
  deps: Deps,
): Promise<void> {
  const card = await message.fetchReference();
  let updated = track;
  let newVersion = false;
  const problems: string[] = [];
  const answer = (content: string) =>
    message.reply({ content, allowedMentions: NO_PING }).catch((e) => log(`couldn't answer the message: ${reason(e)}`));
  /** The track was deleted (from the admin, say) since the card was drawn. */
  const gone = async () => {
    log(`${track.id} is gone: the reply's files weren't used`);
    await safeEdit(card, plain(deletedCard(track.title)));
    const names = [file, image].filter((f) => f !== undefined).map((f) => f.name);
    await answer(`“${track.title}” no longer exists, so ${names.join(" and ")} ${names.length > 1 ? "weren't" : "wasn't"} used.`);
  };

  if (file) {
    try {
      updated = await sendFile(file, deps, (body) => deps.site.addVersion(track.id, body, meta(file)));
      newVersion = true;
      log(`added version ${updated.version} to ${track.id}`);
    } catch (e) {
      if (isGone(e)) return gone();
      problems.push(`Couldn't add ${file.name} as a new version of “${track.title}”: ${sentence(reason(e))}`);
    }
  }
  if (image) {
    try {
      updated = await sendFile(image, deps, (body) => deps.site.setCover(track.id, body, meta(image)));
      log(`set the cover of ${track.id}`);
    } catch (e) {
      if (isGone(e)) return gone();
      problems.push(`Couldn't set ${image.name} as the cover of “${track.title}”: ${sentence(reason(e))}`);
    }
  }

  // The card still shows the track as it is; the reason goes under the reply.
  if (problems.length > 0) await answer(problems.join("\n"));
  if (updated === track) return;
  await safeEdit(card, await cardFor(updated, deps));
  if (newVersion) await followProcessing(card, updated, deps);
}

export async function handleInteraction(interaction: InteractionLike, deps: Deps): Promise<void> {
  const parsed = parseCustomId(interaction.customId);
  if (!parsed) return;
  if (interaction.user.id !== deps.config.adminId) {
    log(`refused ${parsed.action} from ${interaction.user.id}`);
    await interaction.reply({ content: "This isn't yours.", flags: EPHEMERAL });
    return;
  }

  const { action, trackId: id } = parsed;
  switch (action) {
    case "publish":
      return change(interaction, id, { status: "published" }, `published ${id}`, deps);
    case "unpublish":
      return change(interaction, id, { status: "draft" }, `unpublished ${id}`, deps);
    case "mode": {
      const mode = interaction.values?.[0] as DownloadMode | undefined;
      if (mode) await change(interaction, id, { downloadMode: mode }, `set ${id} to ${mode}`, deps);
      return;
    }
    case "refresh":
      return refresh(interaction, id, deps);
    case "infos":
      return openInfos(interaction, id, deps);
    case "infos-modal":
      return saveInfos(interaction, id, deps);
    case "delete":
      return askDelete(interaction, id, deps);
    case "delete-confirm":
      return confirmDelete(interaction, id, deps);
  }
}

const cardTitle = (interaction: InteractionLike) => interaction.message?.embeds[0]?.title ?? "This track";

/** A button, select or modal on a card: acknowledge first (3 s rule), then patch and redraw. */
async function change(interaction: InteractionLike, id: string, patch: TrackPatch, done: string, deps: Deps): Promise<void> {
  await interaction.deferUpdate();
  let track: InternalTrack;
  try {
    track = await deps.site.patchTrack(id, patch);
  } catch (e) {
    return refused(interaction, id, e, deps);
  }
  log(done);
  await interaction.editReply(await cardFor(track, deps));
}

/** Redraws the card from the site: the way out of any state, a stuck "Processing…" included. */
async function refresh(interaction: InteractionLike, id: string, deps: Deps): Promise<void> {
  await interaction.deferUpdate();
  let track: InternalTrack | null;
  try {
    track = await deps.site.getTrack(id);
  } catch (e) {
    log(`couldn't refresh ${id}: ${reason(e)}`);
    await interaction.followUp({ content: reason(e), flags: EPHEMERAL });
    return;
  }
  if (!track) {
    log(`${id} is gone`);
    await interaction.editReply(plain(deletedCard(cardTitle(interaction))));
    return;
  }
  log(`refreshed ${id}`);
  await interaction.editReply(await cardFor(track, deps));
}

/** After a deferred card update failed: say why privately, then redraw the card as the track really is. */
async function refused(interaction: InteractionLike, id: string, e: unknown, deps: Deps): Promise<void> {
  if (isGone(e)) {
    log(`${id} is gone`);
    await interaction.editReply(plain(deletedCard(cardTitle(interaction))));
    return;
  }
  log(`couldn't change ${id}: ${reason(e)}`);
  await interaction.followUp({ content: reason(e), flags: EPHEMERAL });
  // A select menu would otherwise keep showing the refused choice.
  const current = await deps.site.getTrack(id).catch(() => undefined);
  if (current === null) await interaction.editReply(plain(deletedCard(cardTitle(interaction))));
  else if (current) await interaction.editReply(await cardFor(current, deps));
}

const SLOW = Symbol("slow");

function within<T>(promise: Promise<T>, ms: number): Promise<T | typeof SLOW> {
  let timer: NodeJS.Timeout | undefined;
  const slow = new Promise<typeof SLOW>((resolve) => {
    timer = setTimeout(() => resolve(SLOW), ms);
  });
  return Promise.race([promise, slow]).finally(() => clearTimeout(timer));
}

function infosModal(track: InternalTrack): ModalBuilder {
  const field = (id: string, label: string, value: string | null, opts: { required?: boolean; max?: number; placeholder?: string } = {}) => {
    const input = new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short).setRequired(opts.required ?? false);
    if (opts.max) input.setMaxLength(opts.max);
    if (opts.placeholder) input.setPlaceholder(opts.placeholder);
    if (value) input.setValue(value);
    return new LabelBuilder().setLabel(label).setTextInputComponent(input);
  };
  return new ModalBuilder()
    .setCustomId(`cx:infos-modal:${track.id}`)
    .setTitle("Infos")
    .addLabelComponents(
      field("title", "Title", track.title, { required: true, max: 100 }),
      field("bpm", "BPM", track.bpm == null ? null : String(track.bpm), { placeholder: "140" }),
      field("key", "Key", track.key, { placeholder: "Fm" }),
      field("spotifyUrl", "Spotify link", track.spotifyUrl, { placeholder: "https://open.spotify.com/track/…" }),
      field("soundcloudUrl", "SoundCloud link", track.soundcloudUrl, { placeholder: "https://soundcloud.com/…" }),
    );
}

/** The modal must be the first answer, so the prefill is read first, within a budget that keeps the 3 s rule. */
async function openInfos(interaction: InteractionLike, id: string, deps: Deps): Promise<void> {
  if (!interaction.showModal || !interaction.update) return;
  let track: InternalTrack | null | typeof SLOW;
  try {
    track = await within(deps.site.getTrack(id), INFOS_BUDGET_MS);
  } catch (e) {
    log(`couldn't read ${id}: ${reason(e)}`);
    await interaction.reply({ content: reason(e), flags: EPHEMERAL });
    return;
  }
  if (track === SLOW) {
    log(`the site was too slow to open the infos of ${id}`);
    await interaction.reply({ content: "The site is slow to answer. Try again in a moment.", flags: EPHEMERAL });
  } else if (track === null) {
    log(`${id} is gone`);
    await interaction.update(plain(deletedCard(cardTitle(interaction))));
  } else {
    await interaction.showModal(infosModal(track));
  }
}

async function saveInfos(interaction: InteractionLike, id: string, deps: Deps): Promise<void> {
  const onCard = interaction.message !== null;
  if (onCard) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: EPHEMERAL });

  const value = (field: string) => interaction.fields?.getTextInputValue(field).trim() ?? "";
  const patch: TrackPatch = {
    title: value("title"),
    // BPM goes as typed: the site validates it and answers with a readable message.
    bpm: value("bpm") || null,
    key: value("key") || null,
    spotifyUrl: value("spotifyUrl") || null,
    soundcloudUrl: value("soundcloudUrl") || null,
  };
  let track: InternalTrack;
  try {
    track = await deps.site.patchTrack(id, patch);
  } catch (e) {
    if (onCard) return refused(interaction, id, e, deps);
    log(`couldn't change ${id}: ${reason(e)}`);
    await interaction.editReply({ content: isGone(e) ? "This track was deleted." : reason(e) });
    return;
  }
  log(`updated the infos of ${id}`);
  await interaction.editReply(onCard ? await cardFor(track, deps) : { content: "Saved." });
}

async function askDelete(interaction: InteractionLike, id: string, deps: Deps): Promise<void> {
  await interaction.deferReply({ flags: EPHEMERAL });
  let track: InternalTrack | null;
  try {
    track = await deps.site.getTrack(id);
  } catch (e) {
    log(`couldn't read ${id}: ${reason(e)}`);
    await interaction.editReply({ content: reason(e) });
    return;
  }
  if (!track) {
    log(`${id} is gone`);
    if (interaction.message) await safeEdit(interaction.message, plain(deletedCard(cardTitle(interaction))));
    await interaction.editReply({ content: "This track was already deleted." });
    return;
  }
  const confirm = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`cx:delete-confirm:${id}`).setLabel("Delete for good").setStyle(ButtonStyle.Danger),
  );
  await interaction.editReply({ content: `Delete “${track.title}”? Its page, files and stats go with it.`, components: [confirm] });
}

/** Pressed on the private confirmation: the card is found through the ids the site keeps. */
async function confirmDelete(interaction: InteractionLike, id: string, deps: Deps): Promise<void> {
  await interaction.deferUpdate();
  let track: InternalTrack | null = null;
  try {
    track = await deps.site.getTrack(id);
    if (track) await deps.site.deleteTrack(id);
  } catch (e) {
    if (!isGone(e)) {
      log(`couldn't delete ${id}: ${reason(e)}`);
      await interaction.followUp({ content: reason(e), flags: EPHEMERAL });
      return;
    }
  }
  if (!track) {
    await interaction.editReply({ content: "This track was already deleted.", components: [] });
    return;
  }
  log(`deleted ${id}`);
  if (track.discordMessageId) {
    try {
      const card = await interaction.channel?.messages.fetch(track.discordMessageId);
      if (card) await card.edit(plain(deletedCard(track.title)));
    } catch (e) {
      log(`couldn't mark the card of ${id} deleted: ${reason(e)}`);
    }
  }
  await interaction.editReply({ content: `Deleted “${track.title}”.`, components: [] });
}
