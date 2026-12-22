import { describe, expect, test } from "vitest";
import { ProcessingTimeout, TrackGone, waitForProcessing } from "./poll.js";
import { SiteError } from "./site.js";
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

  test("a transient site error does not stop the wait", async () => {
    let t = 0;
    let n = 0;
    const site = {
      getTrack: async () => {
        n++;
        if (n === 2) throw new SiteError(502, "unknown", "The site answered 502.");
        if (n === 3) throw new TypeError("fetch failed");
        return at(n < 5 ? "processing" : "ready");
      },
    };
    const track = await waitForProcessing(site, "t1", { sleep: async (ms) => { t += ms; }, now: () => t });
    expect(track.processing).toBe("ready");
    expect(n).toBe(5);
  });

  test("the timeout carries the latest state of the track", async () => {
    const { site, opts } = setup([at("processing")]);
    const err = await waitForProcessing(site, "t1", opts).catch((e) => e);
    expect(err).toBeInstanceOf(ProcessingTimeout);
    expect(err.track.processing).toBe("processing");
  });

  test("throws when the track disappeared", async () => {
    const { site, opts } = setup([null]);
    await expect(waitForProcessing(site, "t1", opts)).rejects.toThrow(TrackGone);
  });
});
