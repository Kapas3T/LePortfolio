import { expect, test } from "vitest";
import { isAudio, isImage } from "./files";

test("audio files are recognised by type or extension, images separately", () => {
  expect(isAudio({ name: "a.WAV", contentType: null })).toBe(true);
  expect(isAudio({ name: "a.bin", contentType: "audio/flac" })).toBe(true);
  expect(isAudio({ name: "a.png", contentType: "image/png" })).toBe(false);
  expect(isImage({ name: "cover.jpg", contentType: "image/jpeg" })).toBe(true);
  expect(isImage({ name: "a.wav", contentType: "audio/wav" })).toBe(false);
});
