import { beforeEach, expect, test } from "vitest";
import type { PublicTrack } from "@/lib/cx/types";
import { attachSource } from "./source";

/**
 * Just enough of an <audio> element for the native and hq source: setting src reloads
 * (paused, silently, back at 0, as the load algorithm does), and play() does what playResult says.
 */
class FakeAudio extends EventTarget {
  paused = true;
  currentTime = 0;
  loads = 0;
  pauses = 0;
  playResult: "ok" | "refused" | "aborted" = "ok";
  #src = "";

  constructor() {
    super();
    this.addEventListener("pause", () => this.pauses++);
  }
  get src() {
    return this.#src;
  }
  set src(url: string) {
    this.#src = url;
    this.loads++;
    this.paused = true;
    this.currentTime = 0;
  }
  canPlayType() {
    return "";
  }
  hasAttribute() {
    return this.#src !== "";
  }
  removeAttribute() {
    this.#src = "";
  }
  load() {}
  play(): Promise<void> {
    if (this.playResult === "refused") return Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
    if (this.playResult === "aborted") return Promise.reject(new DOMException("Interrupted", "AbortError"));
    if (this.paused) {
      this.paused = false;
      this.dispatchEvent(new Event("play"));
    }
    return Promise.resolve();
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
}

const track = { id: "t1", slug: "t1", title: "T", downloadMode: "open", version: 3 } as PublicTrack;
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

let audio: FakeAudio;
beforeEach(async () => {
  audio = new FakeAudio();
  await attachSource(audio as unknown as HTMLAudioElement, track, 0);
  audio.play(); // the listener presses play
  audio.currentTime = 42;
});

// The hq answer is cached for an hour: a new live version needs a new URL, or a returning listener would mix files.
test("open tracks stream the live version's max-quality file, by a URL naming the version", () => {
  expect(audio.src).toBe("/api/cx/t1/hq?v=3");
});

test("an error reloads once and comes back at the same time, playing", async () => {
  audio.dispatchEvent(new Event("error"));
  await nextTask();
  expect(audio.loads).toBe(2);
  audio.dispatchEvent(new Event("loadedmetadata"));
  expect(audio.currentTime).toBe(42);
  expect(audio.paused).toBe(false);
  expect(audio.pauses).toBe(0);
});

test("a reload whose play() is refused stops, with a pause event the player hears", async () => {
  audio.playResult = "refused";
  audio.dispatchEvent(new Event("error"));
  await nextTask();
  await nextTask();
  expect(audio.paused).toBe(true);
  expect(audio.pauses).toBe(1);
});

test("a reload whose play() is interrupted by a newer load or a pause is left alone", async () => {
  audio.playResult = "aborted";
  audio.dispatchEvent(new Event("error"));
  await nextTask();
  await nextTask();
  expect(audio.pauses).toBe(0);
});

test("a second error within 30 s stops instead of reloading again", async () => {
  audio.dispatchEvent(new Event("error"));
  await nextTask();
  audio.dispatchEvent(new Event("error"));
  await nextTask();
  expect(audio.loads).toBe(2);
  expect(audio.paused).toBe(true);
  expect(audio.pauses).toBe(1);
});
