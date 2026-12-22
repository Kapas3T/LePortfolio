import { describe, expect, test } from "vitest";
import { deletedCard, parseCustomId, receivingCard, trackCard, uploadFailedCard } from "./card.js";
import { sampleTrack } from "./fixtures.js";
import type { InternalTrack } from "./types.js";

const track = (p: Partial<InternalTrack>): InternalTrack => ({ ...sampleTrack, ...p });

function parts(opts: ReturnType<typeof trackCard>) {
  const rows = (opts.components ?? []).map((r) => (r as any).toJSON().components as any[]);
  const embed = (opts.embeds![0] as any).toJSON();
  return { buttons: rows[0], select: rows[1][0], embed, text: JSON.stringify(embed) };
}

describe("trackCard", () => {
  test("a ready draft shows the info line and every component enabled", () => {
    const { buttons, select, embed } = parts(trackCard(track({})));
    expect(embed.color).toBe(0x2340ff);
    expect(embed.title).toBe("Été 2026");
    expect(embed.description).toContain("1:01 · WAV · 5.0 MB");
    expect(embed.description).toContain("Draft");
    expect(embed.description).toContain("Stream only");
    expect(buttons.map((b: any) => [b.custom_id, b.label, b.style, !!b.disabled])).toEqual([
      ["cx:publish:t1", "Publish", 1, false],
      ["cx:infos:t1", "Infos", 2, false],
      ["cx:refresh:t1", "Refresh", 2, false],
      ["cx:delete:t1", "Delete", 4, false],
    ]);
    expect(select.custom_id).toBe("cx:mode:t1");
    expect(select.options.map((o: any) => [o.label, o.default ?? false])).toEqual([
      ["Stream only", true], ["Download with code", false], ["Free download", false],
    ]);
    expect(select.disabled).toBeFalsy();
  });

  test("a code-mode card shows the code; a published one its link and Unpublish", () => {
    const { buttons, text } = parts(trackCard(track({ downloadMode: "code", downloadCode: "1234", status: "published" })));
    expect(text).toContain("Download with code: 1234");
    expect(text).toContain("Published");
    expect(text).toContain("https://kapas.dev/cx/ete");
    expect(buttons[0]).toMatchObject({ custom_id: "cx:unpublish:t1", label: "Unpublish", style: 2 });
  });

  test("a draft does not show the public link", () => {
    expect(parts(trackCard(track({}))).text).not.toContain("https://kapas.dev");
  });

  // A card is never a dead end: whatever the state, it can be refreshed or deleted.
  const usable = ({ buttons, select }: ReturnType<typeof parts>) =>
    [...buttons, select].filter((c: any) => !c.disabled).map((c: any) => c.label ?? c.custom_id);

  // Before a first version is live there is nothing to publish, describe or set a mode for.
  test("a processing card can only be refreshed or deleted", () => {
    const card = parts(trackCard(track({ processing: "processing", liveVersion: null, durationMs: null })));
    expect(card.text).toContain("Processing…");
    expect(card.text).toContain("0:00");
    expect(usable(card)).toEqual(["Refresh", "Delete"]);
  });

  test("an interrupted card says it will retry and can only be refreshed or deleted", () => {
    const card = parts(trackCard(track({ processing: "pending", processingError: "db down", liveVersion: null })));
    expect(card.text).toContain("Interrupted — will retry");
    expect(card.text).not.toContain("Failed");
    expect(usable(card)).toEqual(["Refresh", "Delete"]);
  });

  test("a failed card shows the error and can only be refreshed or deleted", () => {
    const card = parts(trackCard(track({ processing: "failed", processingError: "not audio", liveVersion: null })));
    expect(card.text).toContain("Failed: not audio");
    expect(usable(card)).toEqual(["Refresh", "Delete"]);
  });

  // Version 1 is still live: the track stays published and can be managed while version 2 fails or is processed.
  test("a published track whose new version failed shows the failure and keeps every control", () => {
    const card = parts(trackCard(track({ status: "published", version: 2, liveVersion: 1, processing: "failed", processingError: "not audio" })));
    expect(card.text).toContain("Failed: not audio");
    expect(usable(card)).toEqual(["Unpublish", "Infos", "Refresh", "Delete", "cx:mode:t1"]);
  });

  test("a published track processing a new version keeps every control", () => {
    const card = parts(trackCard(track({ status: "published", version: 2, liveVersion: 1, processing: "processing" })));
    expect(card.text).toContain("Processing…");
    expect(usable(card)).toEqual(["Unpublish", "Infos", "Refresh", "Delete", "cx:mode:t1"]);
  });

  test("an image is referenced as the card attachment", () => {
    const opts = trackCard(track({}), Buffer.from([1]));
    expect(parts(opts).embed.image.url).toBe("attachment://card.png");
    expect(opts.files).toHaveLength(1);
    expect(trackCard(track({})).files ?? []).toHaveLength(0);
  });
});

describe("other cards", () => {
  test("receiving, deleted and failed cards", () => {
    const text = (o: any) => JSON.stringify((o.embeds[0] as any).toJSON());
    expect(text(receivingCard("a.wav"))).toContain("a.wav");
    expect(text(deletedCard("Été"))).toContain("Été");
    expect(text(uploadFailedCard("a.wav", "Too large"))).toContain("Too large");
    expect(receivingCard("a.wav").components).toEqual([]);
  });
});

describe("parseCustomId", () => {
  test("custom ids round-trip and junk is rejected", () => {
    expect(parseCustomId("cx:delete-confirm:abc")).toEqual({ action: "delete-confirm", trackId: "abc" });
    expect(parseCustomId("cx:infos-modal:abc")).toEqual({ action: "infos-modal", trackId: "abc" });
    expect(parseCustomId("cx:refresh:abc")).toEqual({ action: "refresh", trackId: "abc" });
    expect(parseCustomId("cx:hack:abc")).toBeNull();
    expect(parseCustomId("cx:publish:")).toBeNull();
    expect(parseCustomId("other")).toBeNull();
  });
});
