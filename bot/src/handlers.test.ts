import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { handleInteraction, handleMessage, type Deps } from "./handlers.js";
import { SiteError, type CreateMeta, type UploadMeta } from "./site.js";
import { sampleTrack } from "./fixtures.js";
import type { InternalTrack, TrackPatch } from "./types.js";

const CHANNEL = "chan";
const ADMIN = "admin";
const EPHEMERAL = 64;

const text = async (body: ReadableStream<Uint8Array>) => new Response(body).text();
const streamOf = (s: string) =>
  new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(s)); c.close(); } });

/** An in-memory site: tracks are created pending and read back as ready (or as `getState` says). */
function fakeSite() {
  const tracks = new Map<string, InternalTrack>();
  const events: string[] = [];
  const bodies: string[] = [];
  let next = 1;
  const site = {
    tracks,
    events,
    bodies,
    getState: (t: InternalTrack): InternalTrack => ({ ...t, processing: "ready", liveVersion: t.version, durationMs: 61_000 }),
    createTrack: vi.fn(async (body: ReadableStream<Uint8Array>, meta: CreateMeta) => {
      events.push("create");
      bodies.push(await text(body));
      const t: InternalTrack = {
        ...sampleTrack, id: `t${next++}`, title: meta.title ?? "?", bpm: meta.bpm, key: meta.key,
        processing: "pending", liveVersion: null, durationMs: null, original: { name: meta.filename, ext: "wav", size: 3 },
        discordChannelId: meta.channelId, discordMessageId: meta.messageId,
      };
      tracks.set(t.id, t);
      return t;
    }),
    findByMessage: vi.fn(async (messageId: string) => [...tracks.values()].find((t) => t.discordMessageId === messageId) ?? null),
    getTrack: vi.fn(async (id: string) => {
      events.push("get");
      const t = tracks.get(id);
      return t ? site.getState(t) : null;
    }),
    patchTrack: vi.fn(async (id: string, patch: TrackPatch) => {
      events.push("patch");
      const t = tracks.get(id);
      if (!t) throw new SiteError(404, "not_found", "This track doesn't exist.");
      const updated = { ...t, ...patch } as InternalTrack;
      tracks.set(id, updated);
      return updated;
    }),
    addVersion: vi.fn(async (id: string, body: ReadableStream<Uint8Array>, meta: UploadMeta) => {
      bodies.push(await text(body));
      const t = tracks.get(id)!;
      const updated: InternalTrack = { ...t, version: t.version + 1, processing: "pending", original: { ...t.original, name: meta.filename } };
      tracks.set(id, updated);
      return updated;
    }),
    setCover: vi.fn(async (id: string, body: ReadableStream<Uint8Array>) => {
      bodies.push(await text(body));
      const updated = { ...tracks.get(id)!, hasCover: true };
      tracks.set(id, updated);
      return updated;
    }),
    deleteTrack: vi.fn(async (id: string) => {
      if (!tracks.delete(id)) throw new SiteError(404, "not_found", "This track doesn't exist.");
    }),
    cardImage: vi.fn(async () => Buffer.from("png")),
  };
  return site;
}

function setup() {
  const site = fakeSite();
  const sleeps: number[] = [];
  const download = vi.fn(async (url: string) => streamOf(`bytes of ${url} #${download.mock.calls.length}`));
  const deps: Deps = {
    site,
    config: { token: "x", channelId: CHANNEL, adminId: ADMIN, siteUrl: "http://site", internalToken: "y" },
    download,
    sleep: async (ms) => { sleeps.push(ms); },
  };
  return { site, deps, sleeps, download };
}

/** A Discord message the bot can edit; `history` holds every payload it was given. */
function fakeCard(id: string, title = "Été 2026") {
  const history: any[] = [];
  return {
    id,
    channelId: CHANNEL,
    embeds: [{ title }],
    history,
    edit: vi.fn(async (o: any) => { history.push(o); }),
    last: () => history[history.length - 1],
  };
}
type FakeCard = ReturnType<typeof fakeCard>;

const audio = (name: string, contentType: string | null = "audio/wav") => ({ name, contentType, url: `https://cdn.discordapp.com/${name}` });
const image = (name: string) => ({ name, contentType: "image/png", url: `https://cdn.discordapp.com/${name}` });

function fakeMessage(p: {
  content?: string;
  files?: { name: string; contentType: string | null; url: string }[];
  authorId?: string;
  bot?: boolean;
  channelId?: string;
  replyTo?: FakeCard;
}) {
  const cards: FakeCard[] = [];
  const message = {
    id: "user-msg",
    channelId: p.channelId ?? CHANNEL,
    content: p.content ?? "",
    author: { id: p.authorId ?? ADMIN, bot: p.bot ?? false },
    attachments: new Map((p.files ?? []).map((f, i) => [String(i), f])),
    reference: p.replyTo ? { messageId: p.replyTo.id } : null,
    reply: vi.fn(async (o: any) => {
      const card = fakeCard(`card${cards.length + 1}`);
      card.history.push(o);
      cards.push(card);
      return card;
    }),
    fetchReference: vi.fn(async () => p.replyTo!),
  };
  return { message, cards };
}

const embedOf = (o: any) => o.embeds[0].toJSON();
const componentsOf = (o: any) => (o.components ?? []).flatMap((r: any) => (r.toJSON ? r.toJSON() : r).components);

/** A track already on the site, with its card. */
function existing(site: ReturnType<typeof fakeSite>, p: Partial<InternalTrack> = {}) {
  const card = fakeCard("card-old");
  const t: InternalTrack = { ...sampleTrack, id: "t1", discordChannelId: CHANNEL, discordMessageId: card.id, ...p };
  site.tracks.set(t.id, t);
  return { track: t, card };
}

/** `order` records the Discord calls; pass the site's `events` to see both on one timeline. */
function fakeInteraction(customId: string, p: { userId?: string; values?: string[]; fields?: Record<string, string>; card?: FakeCard | null; channelCards?: FakeCard[]; order?: string[] } = {}) {
  const order = p.order ?? [];
  const record = (name: string) => vi.fn(async (o?: any) => { order.push(name); return o; });
  const interaction = {
    customId,
    user: { id: p.userId ?? ADMIN },
    values: p.values,
    fields: p.fields ? { getTextInputValue: (id: string) => p.fields![id] ?? "" } : undefined,
    message: p.card === undefined ? fakeCard("card-old") : p.card,
    channel: { messages: { fetch: vi.fn(async (id: string) => p.channelCards?.find((c) => c.id === id)) } },
    reply: record("reply"),
    deferUpdate: record("deferUpdate"),
    deferReply: record("deferReply"),
    editReply: record("editReply"),
    followUp: record("followUp"),
    showModal: record("showModal"),
    update: record("update"),
    order,
  };
  return interaction;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("handleMessage", () => {
  test("a sound with a caption becomes a draft with its title, BPM and key, and the card ends ready", async () => {
    const { site, deps } = setup();
    const { message, cards } = fakeMessage({ content: "Été 2026 140 Fm\nmixed at night", files: [audio("ete_v3.wav")] });

    await handleMessage(message, deps);

    expect(cards).toHaveLength(1);
    const [card] = cards;
    expect(embedOf(card.history[0]).title).toBe("Receiving…");
    expect(card.history[0].allowedMentions).toEqual({ repliedUser: false });
    expect(site.createTrack).toHaveBeenCalledOnce();
    expect(site.createTrack.mock.calls[0][1]).toEqual({
      filename: "ete_v3.wav", mime: "audio/wav", title: "Été 2026", bpm: 140, key: "Fm", channelId: CHANNEL, messageId: "card1",
    });
    expect(site.bodies[0]).toContain("https://cdn.discordapp.com/ete_v3.wav");
    expect(card.history.some((o) => JSON.stringify(embedOf(o)).includes("Processing…"))).toBe(true);
    const final = card.last();
    expect(embedOf(final)).toMatchObject({ title: "Été 2026", image: { url: "attachment://card.png" } });
    expect(embedOf(final).description).toContain("Draft");
    expect(embedOf(final).description).not.toContain("Processing");
    expect(final.files).toHaveLength(1);
    expect(componentsOf(final).every((c: any) => !c.disabled)).toBe(true);
    expect(console.log).toHaveBeenCalledWith("created track t1");
  });

  test("three audio files in one message make three cards and ignore the caption", async () => {
    const { site, deps } = setup();
    const { message, cards } = fakeMessage({
      content: "Caption 120 Am",
      files: [audio("late_night_v3.wav"), image("cover.png"), audio("b.mp3", "audio/mpeg"), audio("c.flac", null)],
    });

    await handleMessage(message, deps);

    expect(cards.map((c) => embedOf(c.history[0]).description)).toEqual(["late_night_v3.wav", "b.mp3", "c.flac"]);
    expect(site.createTrack.mock.calls.map(([, m]) => [m.title, m.bpm, m.key, m.messageId])).toEqual([
      ["Late night v3", null, null, "card1"],
      ["B", null, null, "card2"],
      ["C", null, null, "card3"],
    ]);
    expect(site.setCover).not.toHaveBeenCalled();
    expect(cards.map((c) => embedOf(c.last()).title)).toEqual(["Late night v3", "B", "C"]);
  });

  test("a file name longer than the site allows is cut to 100 characters", async () => {
    const { site, deps } = setup();
    const { message } = fakeMessage({ files: [audio(`${"very_long_name_".repeat(10)}.wav`)] });

    await handleMessage(message, deps);

    const title = site.createTrack.mock.calls[0][1].title!;
    expect([...title]).toHaveLength(100);
    expect(title.endsWith("…")).toBe(true);
  });

  test("an audio file with an image sets the cover", async () => {
    const { site, deps } = setup();
    const { message, cards } = fakeMessage({ content: "Night", files: [image("art.png"), audio("night.wav")] });

    await handleMessage(message, deps);

    expect(site.setCover).toHaveBeenCalledOnce();
    expect(site.setCover.mock.calls[0][0]).toBe("t1");
    expect(site.setCover.mock.calls[0][2]).toEqual({ filename: "art.png", mime: "image/png" });
    expect(site.bodies).toContainEqual(expect.stringContaining("art.png"));
    expect(site.tracks.get("t1")!.hasCover).toBe(true);
    expect(embedOf(cards[0].last()).title).toBe("Night");
  });

  test("replying to a card with a new file adds a version to that track", async () => {
    const { site, deps } = setup();
    const { card } = existing(site);
    const { message, cards } = fakeMessage({ content: "ignored 99 Am", files: [audio("v2.mp3", "audio/mpeg")], replyTo: card });

    await handleMessage(message, deps);

    expect(site.findByMessage).toHaveBeenCalledWith("card-old");
    expect(site.createTrack).not.toHaveBeenCalled();
    expect(cards).toHaveLength(0);
    expect(site.addVersion).toHaveBeenCalledOnce();
    expect(site.addVersion.mock.calls[0][0]).toBe("t1");
    expect(site.addVersion.mock.calls[0][2]).toEqual({ filename: "v2.mp3", mime: "audio/mpeg" });
    expect(card.history.some((o) => JSON.stringify(embedOf(o)).includes("Processing…"))).toBe(true);
    expect(embedOf(card.last())).toMatchObject({ title: "Été 2026", image: { url: "attachment://card.png" } });
    expect(site.tracks.get("t1")!.version).toBe(2);
  });

  test("replying to a card with only an image changes its cover", async () => {
    const { site, deps } = setup();
    const { card } = existing(site);
    const { message, cards } = fakeMessage({ files: [image("new.png")], replyTo: card });

    await handleMessage(message, deps);

    expect(site.setCover).toHaveBeenCalledOnce();
    expect(site.setCover.mock.calls[0][0]).toBe("t1");
    expect(site.addVersion).not.toHaveBeenCalled();
    expect(site.createTrack).not.toHaveBeenCalled();
    expect(cards).toHaveLength(0);
    expect(site.cardImage).toHaveBeenCalledWith("t1");
    expect(embedOf(card.last()).image.url).toBe("attachment://card.png");
  });

  test("a reply to a card whose track was just deleted marks it Deleted and says the files weren't used", async () => {
    const { site, deps } = setup();
    site.addVersion.mockRejectedValue(new SiteError(404, "not_found", "This track doesn't exist."));
    const { card } = existing(site);
    const { message } = fakeMessage({ files: [audio("v2.wav"), image("art.png")], replyTo: card });

    await handleMessage(message, deps);

    expect(embedOf(card.last())).toMatchObject({ title: "Deleted", description: "Été 2026" });
    expect(site.setCover).not.toHaveBeenCalled();
    expect(message.reply).toHaveBeenCalledOnce();
    expect(message.reply.mock.calls[0][0]).toMatchObject({
      content: "“Été 2026” no longer exists, so v2.wav and art.png weren't used.",
      allowedMentions: { repliedUser: false },
    });
  });

  test("a cover sent to a deleted track says so too", async () => {
    const { site, deps } = setup();
    site.setCover.mockRejectedValue(new SiteError(404, "not_found", "This track doesn't exist."));
    const { card } = existing(site);
    const { message } = fakeMessage({ files: [image("art.png")], replyTo: card });

    await handleMessage(message, deps);

    expect(embedOf(card.last()).title).toBe("Deleted");
    expect(message.reply.mock.calls[0][0].content).toBe("“Été 2026” no longer exists, so art.png wasn't used.");
  });

  test("a reply to a message that is not a card is a normal upload", async () => {
    const { site, deps } = setup();
    const other = fakeCard("someone-elses-message");
    const { message, cards } = fakeMessage({ content: "Fresh 100", files: [audio("fresh.wav")], replyTo: other });

    await handleMessage(message, deps);

    expect(site.addVersion).not.toHaveBeenCalled();
    expect(cards).toHaveLength(1);
    expect(site.createTrack.mock.calls[0][1]).toMatchObject({ title: "Fresh", bpm: 100 });
  });

  test("messages from another user, another channel or a bot are ignored", async () => {
    const { site, deps, download } = setup();
    const { card } = existing(site);
    const messages = [
      fakeMessage({ files: [audio("a.wav")], authorId: "someone" }),
      fakeMessage({ files: [audio("a.wav")], channelId: "general" }),
      fakeMessage({ files: [audio("a.wav")], bot: true }),
      fakeMessage({ content: "just talking" }),
      fakeMessage({ files: [image("cat.png")] }),
      fakeMessage({ content: "nice", replyTo: card }),
    ];

    for (const { message } of messages) await handleMessage(message, deps);

    for (const { message } of messages) expect(message.reply).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
    expect(site.findByMessage).not.toHaveBeenCalled();
    expect(site.createTrack).not.toHaveBeenCalled();
    expect(card.edit).not.toHaveBeenCalled();
  });

  test("an upload that keeps failing turns the card into an error after 3 retries", async () => {
    const { site, deps, sleeps, download } = setup();
    site.createTrack.mockImplementation(async (body) => {
      site.bodies.push(await text(body));
      throw new SiteError(503, "internal", "The site answered 503.");
    });
    const { message, cards } = fakeMessage({ files: [audio("a.wav")] });

    await handleMessage(message, deps);

    expect(sleeps).toEqual([2000, 5000, 10000]);
    expect(site.createTrack).toHaveBeenCalledTimes(4);
    // Each try streams a fresh download: a body can only be read once.
    expect(download).toHaveBeenCalledTimes(4);
    expect(new Set(site.bodies).size).toBe(4);
    const final = embedOf(cards[0].last());
    expect(final.title).toBe("Upload failed");
    expect(final.description).toContain("a.wav");
    expect(final.description).toContain("The site answered 503.");
    expect(console.log).toHaveBeenCalledWith("upload of a.wav failed after 4 tries: The site answered 503.");
  });

  test("a Discord download that times out is downloaded and sent again", async () => {
    const { site, deps, sleeps, download } = setup();
    download.mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    const { message, cards } = fakeMessage({ files: [audio("a.wav")] });

    await handleMessage(message, deps);

    expect(sleeps[0]).toBe(2000);
    expect(download).toHaveBeenCalledTimes(2);
    expect(site.createTrack).toHaveBeenCalledTimes(1);
    expect(embedOf(cards[0].last()).title).toBe("A"); // the track's card, not "Upload failed"
  });

  test("a refused file fails at once with the site's message", async () => {
    const { site, deps, sleeps } = setup();
    site.createTrack.mockRejectedValue(new SiteError(415, "not_audio", "Only audio files can be uploaded."));
    const { message, cards } = fakeMessage({ files: [audio("a.wav")] });

    await handleMessage(message, deps);

    expect(sleeps).toEqual([]);
    expect(embedOf(cards[0].last()).description).toContain("Only audio files can be uploaded.");
  });

  test("a version that can't be uploaded leaves the card as it was and says why under the reply", async () => {
    const { site, deps } = setup();
    site.addVersion.mockRejectedValue(new SiteError(413, "too_large", "This file is too large."));
    const { card } = existing(site);
    const { message } = fakeMessage({ files: [audio("v2.wav")], replyTo: card });

    await handleMessage(message, deps);

    expect(card.edit).not.toHaveBeenCalled();
    expect(message.reply).toHaveBeenCalledOnce();
    expect(message.reply.mock.calls[0][0].content).toContain("This file is too large.");
  });

  test("a sound still processing after 10 minutes keeps its card with a note", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { site, deps } = setup();
    deps.sleep = async (ms) => { vi.setSystemTime(Date.now() + ms); };
    site.getState = (t) => ({ ...t, processing: "processing" });
    const { message, cards } = fakeMessage({ files: [audio("slow.wav")] });

    await handleMessage(message, deps);

    const final = cards[0].last();
    expect(final.content).toBe("Still processing after 10 minutes. Check the admin.");
    expect(embedOf(final).description).toContain("Processing…");
    // Not a dead end: the card can still be refreshed or deleted.
    const usable = componentsOf(final).filter((c: any) => !c.disabled).map((c: any) => c.custom_id);
    expect(usable).toEqual(["cx:refresh:t1", "cx:delete:t1"]);
  });

  test("losing the site while processing keeps the card with a note", async () => {
    const { site, deps } = setup();
    site.getTrack.mockRejectedValue(new SiteError(502, "unknown", "The site answered 502."));
    const { message, cards } = fakeMessage({ files: [audio("a.wav")] });

    await handleMessage(message, deps);

    expect(cards[0].last().content).toBe("Lost contact with the site: The site answered 502. Check the admin.");
  });

  test.each([
    [new SiteError(401, "unauthorized", "The site answered 401."), "The site answered 401."],
    [new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 127.0.0.1:3000") }), "fetch failed (connect ECONNREFUSED 127.0.0.1:3000)."],
  ])("a site that can't be asked about a reply says so under the message (%s)", async (error, said) => {
    const { site, deps } = setup();
    site.findByMessage.mockRejectedValue(error);
    const { message } = fakeMessage({ files: [audio("a.wav")], replyTo: fakeCard("card-old") });

    await handleMessage(message, deps);

    expect(site.createTrack).not.toHaveBeenCalled();
    expect(message.reply.mock.calls[0][0].content).toBe(`Couldn't handle this message: ${said} Nothing was uploaded: post it again.`);
  });

  test("a track deleted while processing turns its card into Deleted", async () => {
    const { site, deps } = setup();
    site.getTrack.mockResolvedValue(null);
    const { message, cards } = fakeMessage({ content: "Gone", files: [audio("gone.wav")] });

    await handleMessage(message, deps);

    expect(embedOf(cards[0].last())).toMatchObject({ title: "Deleted", description: "Gone" });
  });
});

describe("handleInteraction", () => {
  test("someone else pressing a button gets an ephemeral refusal and nothing changes", async () => {
    const { site, deps } = setup();
    existing(site);
    for (const id of ["cx:publish:t1", "cx:refresh:t1", "cx:delete-confirm:t1", "cx:mode:t1", "cx:infos-modal:t1"]) {
      const i = fakeInteraction(id, { userId: "someone", values: ["open"], fields: { title: "Hacked" } });

      await handleInteraction(i, deps);

      expect(i.reply).toHaveBeenCalledWith({ content: "This isn't yours.", flags: EPHEMERAL });
      expect(i.order).toEqual(["reply"]);
      expect(i.message!.edit).not.toHaveBeenCalled();
    }
    expect(site.patchTrack).not.toHaveBeenCalled();
    expect(site.deleteTrack).not.toHaveBeenCalled();
    expect(site.getTrack).not.toHaveBeenCalled();
  });

  test("Publish patches the track and edits the card", async () => {
    const { site, deps } = setup();
    existing(site);
    const i = fakeInteraction("cx:publish:t1", { order: site.events });

    await handleInteraction(i, deps);

    expect(site.patchTrack).toHaveBeenCalledWith("t1", { status: "published" });
    // Discord wants an answer within 3 s: acknowledge before talking to the site.
    expect(site.events).toEqual(["deferUpdate", "patch", "editReply"]);
    const card = i.editReply.mock.calls[0][0];
    expect(card.content).toBe("");
    expect(embedOf(card).description).toContain("Published");
    expect(embedOf(card).description).toContain("https://kapas.dev/cx/ete");
    expect(componentsOf(card)[0]).toMatchObject({ custom_id: "cx:unpublish:t1", label: "Unpublish" });
    expect(console.log).toHaveBeenCalledWith("published t1");
  });

  test("Unpublish and Mode patch the track", async () => {
    const { site, deps } = setup();
    existing(site, { status: "published" });

    await handleInteraction(fakeInteraction("cx:unpublish:t1"), deps);
    site.events.length = 0;
    const mode = fakeInteraction("cx:mode:t1", { values: ["code"], order: site.events });
    await handleInteraction(mode, deps);

    expect(site.patchTrack.mock.calls).toEqual([["t1", { status: "draft" }], ["t1", { downloadMode: "code" }]]);
    expect(site.events).toEqual(["deferUpdate", "patch", "editReply"]);
    expect(embedOf(mode.editReply.mock.calls[0][0]).description).toContain("Draft");
  });

  test("a refused change is explained privately and the card shows the real state", async () => {
    const { site, deps } = setup();
    existing(site);
    site.patchTrack.mockRejectedValue(new SiteError(400, "invalid", "Download mode must be stream_only, code or open."));
    const i = fakeInteraction("cx:mode:t1", { values: ["open"] });

    await handleInteraction(i, deps);

    expect(i.followUp).toHaveBeenCalledWith({ content: "Download mode must be stream_only, code or open.", flags: EPHEMERAL });
    const select = componentsOf(i.editReply.mock.calls[0][0]).find((c: any) => c.custom_id === "cx:mode:t1");
    expect(select.options.find((o: any) => o.default).value).toBe("stream_only");
  });

  test("a button on a track deleted from the admin turns its card into Deleted", async () => {
    const { deps } = setup();
    const i = fakeInteraction("cx:publish:t1", { card: fakeCard("card-old", "Old song") });

    await handleInteraction(i, deps);

    expect(embedOf(i.editReply.mock.calls[0][0])).toMatchObject({ title: "Deleted", description: "Old song" });
  });

  test("Refresh on a still-processing card redraws it as ready once the site says ready", async () => {
    const { site, deps } = setup();
    existing(site, { processing: "processing" });
    const i = fakeInteraction("cx:refresh:t1", { order: site.events });

    await handleInteraction(i, deps);

    expect(site.events).toEqual(["deferUpdate", "get", "editReply"]);
    const card = i.editReply.mock.calls[0][0];
    expect(card.content).toBe("");
    expect(embedOf(card).description).not.toContain("Processing");
    expect(embedOf(card).image.url).toBe("attachment://card.png");
    expect(componentsOf(card).every((c: any) => !c.disabled)).toBe(true);
    expect(console.log).toHaveBeenCalledWith("refreshed t1");
  });

  test("Refresh on a track that is gone turns the card into Deleted", async () => {
    const { deps } = setup();
    const i = fakeInteraction("cx:refresh:t1", { card: fakeCard("card-old", "Old song") });

    await handleInteraction(i, deps);

    expect(i.editReply.mock.calls[0][0]).toMatchObject({ content: "", files: [], components: [] });
    expect(embedOf(i.editReply.mock.calls[0][0])).toMatchObject({ title: "Deleted", description: "Old song" });
  });

  test("Refresh when the site can't answer says why privately and leaves the card", async () => {
    const { site, deps } = setup();
    site.getTrack.mockRejectedValue(new SiteError(500, "internal", "The site answered 500."));
    const i = fakeInteraction("cx:refresh:t1");

    await handleInteraction(i, deps);

    expect(i.followUp).toHaveBeenCalledWith({ content: "The site answered 500.", flags: EPHEMERAL });
    expect(i.editReply).not.toHaveBeenCalled();
  });

  test("Infos opens a modal filled with the track's current infos", async () => {
    const { site, deps } = setup();
    existing(site, { spotifyUrl: "https://open.spotify.com/track/1", key: null });
    const i = fakeInteraction("cx:infos:t1");

    await handleInteraction(i, deps);

    expect(i.order).toEqual(["showModal"]);
    const modal = i.showModal.mock.calls[0][0].toJSON();
    expect(modal.custom_id).toBe("cx:infos-modal:t1");
    const inputs = modal.components.map((c: any) => [c.label, c.component.custom_id, c.component.value ?? "", !!c.component.required]);
    expect(inputs).toEqual([
      ["Title", "title", "Été 2026", true],
      ["BPM", "bpm", "140", false],
      ["Key", "key", "", false],
      ["Spotify link", "spotifyUrl", "https://open.spotify.com/track/1", false],
      ["SoundCloud link", "soundcloudUrl", "", false],
    ]);
    expect(modal.components[0].component.max_length).toBe(100);
  });

  test("saving the modal patches every info and edits the card", async () => {
    const { site, deps } = setup();
    existing(site);
    const i = fakeInteraction("cx:infos-modal:t1", {
      fields: { title: " New name ", bpm: "128", key: "", spotifyUrl: "https://open.spotify.com/track/2", soundcloudUrl: "" },
      order: site.events,
    });

    await handleInteraction(i, deps);

    expect(site.events).toEqual(["deferUpdate", "patch", "editReply"]);
    expect(site.patchTrack).toHaveBeenCalledWith("t1", {
      title: "New name", bpm: "128", key: null, spotifyUrl: "https://open.spotify.com/track/2", soundcloudUrl: null,
    });
    expect(embedOf(i.editReply.mock.calls[0][0]).title).toBe("New name");
  });

  test("an invalid BPM in the modal is answered with the site's message", async () => {
    const { site, deps } = setup();
    existing(site);
    site.patchTrack.mockRejectedValue(new SiteError(400, "invalid", "BPM must be a whole number between 40 and 300."));
    const i = fakeInteraction("cx:infos-modal:t1", { fields: { title: "Été 2026", bpm: "fast" }, order: site.events });

    await handleInteraction(i, deps);

    expect(site.events.slice(0, 2)).toEqual(["deferUpdate", "followUp"]);
    expect(i.followUp).toHaveBeenCalledWith({ content: "BPM must be a whole number between 40 and 300.", flags: EPHEMERAL });
    expect(embedOf(i.editReply.mock.calls[0][0]).title).toBe("Été 2026");
  });

  test("Delete asks for confirmation; confirming deletes and marks the card deleted", async () => {
    const { site, deps } = setup();
    const { card } = existing(site);

    const ask = fakeInteraction("cx:delete:t1", { card, order: site.events });
    await handleInteraction(ask, deps);

    expect(site.events).toEqual(["deferReply", "get", "editReply"]);
    expect(ask.deferReply).toHaveBeenCalledWith({ flags: EPHEMERAL });
    const prompt = ask.editReply.mock.calls[0][0];
    expect(prompt.content).toContain("Été 2026");
    expect(componentsOf(prompt)).toMatchObject([{ custom_id: "cx:delete-confirm:t1", label: "Delete for good", style: 4 }]);
    expect(site.deleteTrack).not.toHaveBeenCalled();
    expect(card.edit).not.toHaveBeenCalled();

    site.events.length = 0;
    const confirm = fakeInteraction("cx:delete-confirm:t1", { card: fakeCard("ephemeral-prompt"), channelCards: [card], order: site.events });
    await handleInteraction(confirm, deps);

    expect(site.events.slice(0, 2)).toEqual(["deferUpdate", "get"]);
    expect(site.deleteTrack).toHaveBeenCalledWith("t1");
    expect(embedOf(card.last())).toMatchObject({ title: "Deleted", description: "Été 2026" });
    // The old card image goes too, or Discord would show it as a loose file under "Deleted".
    expect(card.last()).toMatchObject({ content: "", files: [], components: [] });
    expect(confirm.editReply).toHaveBeenCalledWith({ content: "Deleted “Été 2026”.", components: [] });
    expect(console.log).toHaveBeenCalledWith("deleted t1");
  });

  test("Delete on a track that is already gone marks the card deleted at once", async () => {
    const { site, deps } = setup();
    const card = fakeCard("card-old", "Old song");
    const i = fakeInteraction("cx:delete:t1", { card });

    await handleInteraction(i, deps);

    expect(embedOf(card.last())).toMatchObject({ title: "Deleted", description: "Old song" });
    expect(i.editReply).toHaveBeenCalledWith({ content: "This track was already deleted." });
    expect(site.deleteTrack).not.toHaveBeenCalled();
  });

  test("custom ids that aren't the bot's are ignored", async () => {
    const { deps } = setup();
    const i = fakeInteraction("other:thing", { userId: "someone" });

    await handleInteraction(i, deps);

    expect(i.order).toEqual([]);
  });
});
