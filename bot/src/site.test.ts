import { describe, expect, test } from "vitest";
import { SiteClient, SiteError, TIMEOUTS, withRetries } from "./site.js";
import { sampleTrack } from "./fixtures.js";

const streamOf = (s: string) =>
  new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(s)); c.close(); } });

function client(handler: (r: Request) => Response | Promise<Response>) {
  const calls: Request[] = [];
  const site = new SiteClient("http://web:3000", "tok", async (input, init) => {
    const r = new Request(input, init);
    calls.push(r);
    return handler(r);
  });
  return { site, calls };
}

describe("SiteClient", () => {
  test("createTrack streams the file with encoded headers and the bearer token", async () => {
    const { site, calls } = client(() => Response.json(sampleTrack, { status: 201 }));
    await site.createTrack(streamOf("abc"), { filename: "été.wav", mime: "audio/wav", title: "Été 2026", bpm: 140, key: "Fm", channelId: "c", messageId: "m" });
    const r = calls[0];
    expect(r.url).toBe("http://web:3000/api/internal/tracks");
    expect(r.method).toBe("POST");
    expect(r.headers.get("authorization")).toBe("Bearer tok");
    expect(decodeURIComponent(r.headers.get("x-title")!)).toBe("Été 2026");
    expect(decodeURIComponent(r.headers.get("x-filename")!)).toBe("été.wav");
    expect(r.headers.get("x-mime")).toBe("audio/wav");
    expect(r.headers.get("x-bpm")).toBe("140");
    expect(r.headers.get("x-key")).toBe("Fm");
    expect(r.headers.get("x-discord-channel-id")).toBe("c");
    expect(r.headers.get("x-discord-message-id")).toBe("m");
    expect(await r.text()).toBe("abc");
  });

  test("API errors carry the site's message", async () => {
    const { site } = client(() => Response.json({ error: "invalid", message: "BPM must be a whole number." }, { status: 400 }));
    const err = await site.patchTrack("t1", { bpm: "x" }).catch((e) => e);
    expect(err).toBeInstanceOf(SiteError);
    expect(err).toMatchObject({ status: 400, code: "invalid", message: "BPM must be a whole number." });
  });

  test("a non-JSON error gets a generic message without the body", async () => {
    const { site } = client(() => new Response("<html>secret tok</html>", { status: 502 }));
    const err = await site.deleteTrack("t1").catch((e) => e);
    expect(err).toBeInstanceOf(SiteError);
    expect(err.status).toBe(502);
    expect(err.message).toBe("The site answered 502.");
  });

  test("an error body with only a code keeps the code and gets a generic message", async () => {
    const { site } = client(() => Response.json({ error: "unauthorized" }, { status: 401 }));
    const err = await site.getTrack("t1").catch((e) => e);
    expect(err).toBeInstanceOf(SiteError);
    expect(err).toMatchObject({ status: 401, code: "unauthorized", message: "The site answered 401." });
  });

  test("getTrack and findByMessage return null on 404", async () => {
    const { site, calls } = client(() => Response.json({ error: "not_found", message: "no" }, { status: 404 }));
    expect(await site.getTrack("t1")).toBeNull();
    expect(await site.findByMessage("m 1")).toBeNull();
    expect(calls[1].url).toBe("http://web:3000/api/internal/tracks?discordMessageId=m%201");
  });

  test("patch, delete, version, cover and card use the right routes", async () => {
    const { site, calls } = client((r) =>
      r.url.endsWith("card.png") ? new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } })
      : r.method === "DELETE" ? new Response(null, { status: 204 })
      : Response.json(sampleTrack));
    await site.patchTrack("t1", { title: "x" });
    await site.deleteTrack("t1");
    await site.addVersion("t1", streamOf("v"), { filename: "v.wav", mime: null });
    await site.setCover("t1", streamOf("c"), { filename: "c.png", mime: "image/png" });
    const img = await site.cardImage("t1");
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      "PATCH /api/internal/tracks/t1",
      "DELETE /api/internal/tracks/t1",
      "POST /api/internal/tracks/t1/version",
      "POST /api/internal/tracks/t1/cover",
      "GET /api/internal/tracks/t1/card.png",
    ]);
    expect(await calls[0].json()).toEqual({ title: "x" });
    expect([...img]).toEqual([1, 2, 3]);
  });
});

describe("timeouts", () => {
  /** A site that answers after `ms`, unless the call is aborted first. */
  const slowSite = (ms: number[]) => {
    let call = 0;
    return (_input: string | URL | Request, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(Response.json(sampleTrack)), ms[call++] ?? 0);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(init.signal!.reason);
      });
    });
  };

  test("are 30 s for JSON calls and 10 minutes for uploads", () => {
    expect(TIMEOUTS).toEqual({ json: 30_000, upload: 600_000 });
  });

  test("a JSON call that hangs fails with a timeout; an upload gets longer", async () => {
    const site = new SiteClient("http://web:3000", "tok", slowSite([200, 200]), { json: 20, upload: 2000 });
    const err = await site.getTrack("t1").catch((e) => e);
    expect(err).toMatchObject({ name: "TimeoutError" });
    expect(await site.addVersion("t1", streamOf("v"), { filename: "v.wav", mime: null })).toEqual(sampleTrack);
  });

  test("a call that timed out is tried again, like a network error", async () => {
    const site = new SiteClient("http://web:3000", "tok", slowSite([10_000, 0]), { json: 20, upload: 20 });
    const waits: number[] = [];
    const track = await withRetries(() => site.findByMessage("m"), undefined, async (ms) => { waits.push(ms); });
    expect(track).toEqual(sampleTrack);
    expect(waits).toEqual([2000]);
  });
});

describe("withRetries", () => {
  const run = async (fn: () => Promise<string>) => {
    const waits: number[] = [];
    const result = await withRetries(fn, undefined, async (ms) => { waits.push(ms); }).then((v) => ({ v }), (e) => ({ e }));
    return { waits, ...result };
  };

  test("retries wait 2, 5 and 10 s on server errors, then rethrows the last error", async () => {
    let n = 0;
    const { waits, e } = await run(async () => { n++; throw new SiteError(503, "internal", `try ${n}`); });
    expect(waits).toEqual([2000, 5000, 10000]);
    expect(n).toBe(4);
    expect((e as Error).message).toBe("try 4");
  });

  test("retries network errors and returns the first success", async () => {
    let n = 0;
    const { waits, v } = await run(async () => { if (++n < 3) throw new TypeError("fetch failed"); return "ok"; });
    expect(v).toBe("ok");
    expect(waits).toEqual([2000, 5000]);
  });

  test("never retries 4xx", async () => {
    let n = 0;
    const { waits, e } = await run(async () => { n++; throw new SiteError(400, "invalid", "bad"); });
    expect(n).toBe(1);
    expect(waits).toEqual([]);
    expect((e as SiteError).status).toBe(400);
  });
});
