export type TrackErrorCode = "not_found" | "invalid" | "not_ready" | "too_large" | "not_audio";

const STATUS: Record<TrackErrorCode, number> = {
  not_found: 404,
  invalid: 400,
  not_ready: 409,
  too_large: 413,
  not_audio: 415,
};

export class TrackError extends Error {
  constructor(readonly code: TrackErrorCode, message: string) {
    super(message);
    this.name = "TrackError";
  }
}

/** Expected failures carry their message; anything else is logged and hidden. */
export function errorResponse(e: unknown): Response {
  if (e instanceof TrackError) {
    return Response.json({ error: e.code, message: e.message }, { status: STATUS[e.code] });
  }
  console.error(e);
  return Response.json({ error: "internal" }, { status: 500 });
}
