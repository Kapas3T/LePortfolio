import type { InternalTrack, TrackPatch } from "./types.js";

export class SiteError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = "SiteError";
  }
}

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type Body = ReadableStream<Uint8Array>;

export interface UploadMeta {
  filename: string;
  mime: string | null;
}

export interface CreateMeta extends UploadMeta {
  title: string | null;
  bpm: number | null;
  key: string | null;
  channelId: string;
  messageId: string;
}

async function toError(res: Response): Promise<SiteError> {
  try {
    const data = (await res.json()) as { error?: unknown; message?: unknown };
    if (typeof data.error === "string") {
      // 401, 403 and 500 bodies carry only the code.
      const message = typeof data.message === "string" ? data.message : `The site answered ${res.status}.`;
      return new SiteError(res.status, data.error, message);
    }
  } catch {
    // not the API's JSON
  }
  return new SiteError(res.status, "unknown", `The site answered ${res.status}.`);
}

export class SiteClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private async request(path: string, init: RequestInit & { duplex?: "half" } = {}, headers: Record<string, string> = {}): Promise<Response> {
    const res = await this.fetchImpl(new URL(path, this.baseUrl), {
      ...init,
      headers: { authorization: `Bearer ${this.token}`, ...headers },
    });
    if (!res.ok) throw await toError(res);
    return res;
  }

  private async json(path: string, init?: RequestInit & { duplex?: "half" }, headers?: Record<string, string>): Promise<InternalTrack> {
    return (await (await this.request(path, init, headers)).json()) as InternalTrack;
  }

  private upload(path: string, body: Body, meta: UploadMeta, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = {
      "content-type": "application/octet-stream",
      "x-filename": encodeURIComponent(meta.filename),
      ...extra,
    };
    if (meta.mime) headers["x-mime"] = meta.mime;
    return this.json(path, { method: "POST", body, duplex: "half" }, headers);
  }

  createTrack(body: Body, meta: CreateMeta): Promise<InternalTrack> {
    const extra: Record<string, string> = {
      "x-discord-channel-id": meta.channelId,
      "x-discord-message-id": meta.messageId,
    };
    if (meta.title) extra["x-title"] = encodeURIComponent(meta.title);
    if (meta.bpm != null) extra["x-bpm"] = String(meta.bpm);
    if (meta.key) extra["x-key"] = meta.key;
    return this.upload("/api/internal/tracks", body, meta, extra);
  }

  private async orNull(path: string): Promise<InternalTrack | null> {
    try {
      return await this.json(path);
    } catch (e) {
      if (e instanceof SiteError && e.status === 404) return null;
      throw e;
    }
  }

  findByMessage(messageId: string): Promise<InternalTrack | null> {
    return this.orNull(`/api/internal/tracks?discordMessageId=${encodeURIComponent(messageId)}`);
  }

  getTrack(id: string): Promise<InternalTrack | null> {
    return this.orNull(`/api/internal/tracks/${encodeURIComponent(id)}`);
  }

  patchTrack(id: string, patch: TrackPatch): Promise<InternalTrack> {
    return this.json(`/api/internal/tracks/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }, { "content-type": "application/json" });
  }

  addVersion(id: string, body: Body, meta: UploadMeta): Promise<InternalTrack> {
    return this.upload(`/api/internal/tracks/${encodeURIComponent(id)}/version`, body, meta);
  }

  setCover(id: string, body: Body, meta: UploadMeta): Promise<InternalTrack> {
    return this.upload(`/api/internal/tracks/${encodeURIComponent(id)}/cover`, body, meta);
  }

  async deleteTrack(id: string): Promise<void> {
    await this.request(`/api/internal/tracks/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async cardImage(id: string): Promise<Buffer> {
    const res = await this.request(`/api/internal/tracks/${encodeURIComponent(id)}/card.png`);
    return Buffer.from(await res.arrayBuffer());
  }
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Retries network errors and 5xx answers after each delay; 4xx fail at once. */
export async function withRetries<T>(
  fn: () => Promise<T>,
  delays: number[] = [2000, 5000, 10000],
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const retryable = !(e instanceof SiteError) || e.status >= 500;
      if (!retryable || attempt >= delays.length) throw e;
      await sleep(delays[attempt]);
    }
  }
}
