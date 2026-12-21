import { describe, expect, test } from "vitest";
import { waitForProcessing } from "./poll.js";
import { sampleTrack } from "./fixtures.js";
import type { InternalTrack, ProcessingState } from "./types.js";

const at = (processing: ProcessingState, processingError: string | null = null): InternalTrack => ({ ...sampleTrack, processing, processingError });

function setup(states: (InternalTrack | null)[]) {
  let t = 0;
  let i = 0;
  const site = { getTrack: async () => states[Math.min(i++, states.length - 1)] };
  const opts = { sleep: async (ms: number) => { t += ms; }, now: () => t };
  return { site, opts, polls: () => i };
}

describe("waitForProcessing", () => {
  test("stops on ready", async () => {
    const { site, opts, polls } = setup([at("pending"), at("processing"), at("ready")]);
    expect((await waitForProcessing(site, "t1", opts)).processing).toBe("ready");
    expect(polls()).toBe(3);
  });

  test("stops on failed", async () => {
    const { site, opts } = setup([at("processing"), at("failed", "bad audio")]);
    expect(await waitForProcessing(site, "t1", opts)).toMatchObject({ processing: "failed", processingError: "bad audio" });
  });

  test("gives up after 10 minutes, including an interrupted row", async () => {
    const { site, opts } = setup([at("pending", "server restarted")]);
    await expect(waitForProcessing(site, "t1", opts)).rejects.toThrow("Processing took more than 10 minutes");
  });

  test("throws when the track disappeared", async () => {
    const { site, opts } = setup([null]);
    await expect(waitForProcessing(site, "t1", opts)).rejects.toThrow("Track not found");
  });
});
