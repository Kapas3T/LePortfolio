// normalizeKey and titleFromFilename mirror kaportfolio/lib/cx/text.ts: keep in sync.

export function normalizeKey(input: string): string | null {
  const s = input.replace(/♯/g, "#").replace(/♭/g, "b").trim();
  const m = /^([A-Ga-g])([#b]?)\s*(m|min|minor|maj|major)?$/i.exec(s);
  if (!m) return null;
  // The flat sign is the only lowercase-sensitive part: "B" is a root, "b" a flat.
  const accidental = s[1] === "#" || s[1] === "b" ? s[1] : "";
  const quality = s.slice(1 + accidental.length).trim().toLowerCase();
  if (!/^(|m|min|minor|maj|major)$/.test(quality)) return null;
  const minor = quality === "m" || quality === "min" || quality === "minor";
  return `${s[0].toUpperCase()}${accidental}${minor ? "m" : ""}`;
}

export function titleFromFilename(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base ? base[0].toUpperCase() + base.slice(1) : "Untitled";
}

const TITLE_MAX = 100;

/** Fits a title to the site's 100 characters (code points, like the site counts them). */
export function fitTitle(title: string): string {
  const chars = [...title.trim()];
  if (chars.length <= TITLE_MAX) return chars.join("");
  return `${chars.slice(0, TITLE_MAX - 1).join("").trimEnd()}…`;
}

export interface Caption {
  title: string | null;
  bpm: number | null;
  key: string | null;
}

const SEPARATORS = new Set(["|", "-", "·", ","]);
const EDGE_SEPARATORS = /^[\s|\-·,]+|[\s|\-·,]+$/g;

function asBpm(token: string): number | null {
  const m = /^(\d{2,3})(bpm)?$/i.exec(token);
  const n = m ? Number(m[1]) : NaN;
  return n >= 40 && n <= 300 ? n : null;
}

/**
 * Reads "Title 140 Fm" style captions: the trailing group (separators, one BPM,
 * one key) is peeled off the first non-empty line, the rest is the title.
 * A key only counts next to a BPM or a separator, so "I Am" and "Plan A" stay titles.
 */
export function parseCaption(text: string): Caption {
  const line = (text.split("\n").find((l) => l.trim()) ?? "").trim();
  // Separators `|`, `·` and `,` are tokens of their own; offsets let the title keep its exact characters.
  const found = [...line.matchAll(/[|·,]|[^\s|·,]+/g)];
  const tokens = found.map((m) => m[0]);

  let end = tokens.length;
  let bpm: number | null = null;
  let key: string | null = null;
  let keyStart = -1;
  let keyEnd = -1;

  while (end > 0) {
    const token = tokens[end - 1];
    if (SEPARATORS.has(token)) {
      end--;
    } else if (bpm === null && asBpm(token) !== null) {
      bpm = asBpm(token);
      end--;
    } else if (key === null && normalizeKey(token)) {
      key = normalizeKey(token);
      keyStart = end - 1;
      keyEnd = end;
      end--;
    } else if (key === null && end >= 2 && normalizeKey(`${tokens[end - 2]} ${token}`)) {
      key = normalizeKey(`${tokens[end - 2]} ${token}`);
      keyStart = end - 2;
      keyEnd = end;
      end -= 2;
    } else {
      break;
    }
  }

  if (key !== null && bpm === null && !(keyStart > 0 && SEPARATORS.has(tokens[keyStart - 1]))) {
    // A bare key-looking word ("I Am", "Plan A") belongs to the title.
    key = null;
    end = keyEnd;
  }

  const last = found[end - 1];
  const title = end > 0 ? line.slice(0, last.index + last[0].length).replace(EDGE_SEPARATORS, "") : "";
  return { title: title || null, bpm, key };
}
