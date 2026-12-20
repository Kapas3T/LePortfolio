import { expect, test } from "vitest";
import { pickFeatured } from "./featured";
import type { PublicTrack, TrackKind } from "./types";

test("the featured track is the newest unreleased one, else the newest", () => {
  const t = (id: string, kind: TrackKind) => ({ id, kind }) as PublicTrack;
  expect(pickFeatured([t("r", "released"), t("u1", "unreleased"), t("u2", "unreleased")])?.id).toBe("u1");
  expect(pickFeatured([t("r1", "released"), t("r2", "released")])?.id).toBe("r1");
  expect(pickFeatured([])).toBeNull();
});
