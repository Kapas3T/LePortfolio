import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ImageResponse } from "next/og";
import { barHeights } from "@/components/cx/meter-math";
import type { Track } from "@/lib/db/schema";
import { run } from "./ffmpeg";
import { coverFile, ifExists } from "./storage";
import { toPublicTrack } from "./tracks";
import type { TrackKind } from "./types";

// The preview image of a track: the _CX page's meter on night, the title in the site's big wide type. It is the
// link preview (Discord, WhatsApp, iMessage) and the card the bot posts. Colours are the tokens of globals.css.
const NIGHT = "#090c2b";
const PAPER = "#eef0f4";
const DIM = "#8e95aa";
const SIGNAL = "#7084ff";
const UNLIT = "rgba(238, 240, 244, 0.2)";

const WIDTH = 1200;
const HEIGHT = 630;
const PAD = 64;
const BARS = 48;
const LIT = 2 / 3;
const COVER = 430;
const COVER_GAP = 56;
const METER_HEIGHT = 130;

/** Wide type runs about this many ems per character. */
const EM_PER_CHAR = 0.8;
const TITLE_SIZES = [96, 80, 66, 54];

/** The biggest size at which the title fits on two lines of the given width; the smallest otherwise (the clamp then cuts it). */
export function titleSize(title: string, width: number): number {
  return TITLE_SIZES.find((size) => title.length <= 2 * Math.floor(width / (size * EM_PER_CHAR))) ?? TITLE_SIZES[TITLE_SIZES.length - 1];
}

let font: Promise<Buffer> | undefined;
const archivo = () => (font ??= fs.readFile(path.join(process.cwd(), "assets/fonts/Archivo-Expanded-ExtraBold.ttf")));

function coverUrl(cover: ArrayBuffer): string {
  const mime = new Uint8Array(cover, 0, 1)[0] === 0x89 ? "image/png" : "image/jpeg";
  return `data:${mime};base64,${Buffer.from(cover).toString("base64")}`;
}

/** The track's cover as PNG or JPEG bytes, or null without one. The renderer can't read WebP: ffmpeg converts it. */
export async function readCover(track: Pick<Track, "id" | "coverExt">): Promise<ArrayBuffer | null> {
  if (!track.coverExt) return null;
  const file = coverFile(track.id, track.coverExt);
  try {
    const bytes = await ifExists(track.coverExt === "webp" ? webpAsPng(file) : fs.readFile(file));
    return bytes ? new Uint8Array(bytes).buffer : null;
  } catch (e) {
    // A cover must never break a link preview: the card goes out without it.
    console.warn(`cx: cover of track ${track.id} unreadable, rendering the card without it`, e);
    return null;
  }
}

async function webpAsPng(file: string): Promise<Buffer> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cx-cover-"));
  try {
    const out = path.join(dir, "cover.png");
    await run("ffmpeg", ["-v", "error", "-i", file, "-frames:v", "1", "-vf", `scale=${COVER * 2}:-2`, out]);
    return await fs.readFile(out);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export interface TrackCardInput {
  title: string;
  peaks: number[];
  kind: TrackKind;
  bpm: number | null;
  key: string | null;
  cover?: ArrayBuffer | null;
}

/** What crawlers and chat apps may keep: titles, covers and publication change under the same URL. */
export const PREVIEW_CACHE = "public, max-age=300, s-maxage=300";

/** The card as a finished response. A cover the renderer rejects (corrupt image) is dropped and the card drawn again without it. */
export async function renderTrackCard(input: TrackCardInput, cacheControl: string = PREVIEW_CACHE): Promise<Response> {
  const fontData = await archivo();
  const headers = { "content-type": "image/png", "cache-control": cacheControl };
  if (input.cover) {
    try {
      return new Response(await draw(input, input.cover, fontData).arrayBuffer(), { headers });
    } catch (e) {
      console.warn("cx: cover rejected by the renderer, rendering the card without it", e);
    }
  }
  return new Response(await draw(input, null, fontData).arrayBuffer(), { headers });
}

function draw(input: TrackCardInput, cover: ArrayBuffer | null, fontData: Buffer): ImageResponse {
  const { title, kind, bpm, key } = input;
  const columnWidth = WIDTH - 2 * PAD - (cover ? COVER + COVER_GAP : 0);
  const size = titleSize(title, columnWidth);
  const bars = barHeights(input.peaks, BARS);
  const meta = [kind === "released" ? "Released" : "Unreleased", bpm != null && `${bpm} BPM`, key].filter(Boolean).join(" · ");

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: NIGHT, color: PAPER, fontFamily: "Archivo", padding: PAD }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: columnWidth, height: "100%" }}>
          <div style={{ display: "flex", fontSize: 44, lineHeight: 1 }}>_CX</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "flex-end", height: METER_HEIGHT, gap: cover ? 4 : 6, marginBottom: 40 }}>
              {bars.map((h, i) => (
                <div key={i} style={{ flex: 1, height: Math.max(3, Math.round(h * METER_HEIGHT)), borderRadius: 2, background: i < BARS * LIT ? SIGNAL : UNLIT }} />
              ))}
            </div>
            <div style={{ display: "block", fontSize: size, lineHeight: 1.04, letterSpacing: "-0.01em", lineClamp: 2, wordBreak: "break-word" }}>{title}</div>
            <div style={{ display: "flex", fontSize: 30, color: DIM, marginTop: 22, height: 36 }}>{meta}</div>
          </div>
        </div>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- satori renders plain <img>
          <img src={coverUrl(cover)} width={COVER} height={COVER} alt="" style={{ position: "absolute", top: PAD, right: PAD, width: COVER, height: COVER, objectFit: "cover", borderRadius: 4 }} />
        ) : null}
        <div style={{ display: "flex", position: "absolute", right: PAD, bottom: PAD, fontSize: 30, lineHeight: 1.2, color: SIGNAL }}>kapas3t.com/cx</div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT, fonts: [{ name: "Archivo", data: fontData, weight: 800, style: "normal" }] },
  );
}

/** The card of a stored track, draft or not. */
export async function renderCardOf(track: Track, cacheControl?: string): Promise<Response> {
  return renderTrackCard({
    title: track.title,
    peaks: track.peaks ?? [],
    kind: toPublicTrack(track).kind,
    bpm: track.bpm,
    key: track.key,
    cover: await readCover(track),
  }, cacheControl);
}
