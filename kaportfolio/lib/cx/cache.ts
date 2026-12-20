import { revalidateTag } from "next/cache";

export const CX_TAG = "cx";

/** Expires the cached public list. Outside a request (the processing queue) this is best effort: the 60 s cache life is the backstop. */
export function onTrackChanged(): void {
  try {
    revalidateTag(CX_TAG, { expire: 0 });
  } catch {
    // No request store: nothing to revalidate from here.
  }
}
