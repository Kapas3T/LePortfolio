import { expect, test } from "vitest";
import type { InternalTrack } from "@/lib/cx/types";
import { isBeingProcessed } from "./AdminTrackList";

const track = (processing: InternalTrack["processing"], processingError: string | null = null) =>
  ({ processing, processingError }) as InternalTrack;

// The page polls while this is true: an interrupted file only starts again with the server, so polling can't help.
test("only a queued or running file is being processed; an interrupted one is not", () => {
  expect(isBeingProcessed(track("pending"))).toBe(true);
  expect(isBeingProcessed(track("processing"))).toBe(true);
  expect(isBeingProcessed(track("pending", "db down"))).toBe(false);
  expect(isBeingProcessed(track("ready"))).toBe(false);
  expect(isBeingProcessed(track("failed", "not audio"))).toBe(false);
});
