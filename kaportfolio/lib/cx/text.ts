export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "untitled";
}

// bot/src/parse.ts mirrors normalizeKey and titleFromFilename: keep them in sync.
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

export function parseBpm(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 40 && n <= 300 ? n : null;
}

const RELEASE_HOSTS = {
  spotify: ["open.spotify.com", "spotify.link"],
  soundcloud: ["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com", "on.soundcloud.com"],
} as const;

export function normalizeReleaseUrl(kind: "spotify" | "soundcloud", url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
  const hosts: readonly string[] = RELEASE_HOSTS[kind];
  return hosts.includes(parsed.hostname) ? parsed.href : null;
}

export function titleFromFilename(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base ? base[0].toUpperCase() + base.slice(1) : "Untitled";
}

/** "3:42". Anything that is not a finite number (an audio duration before its metadata loads) shows 0:00. */
export function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const s = total % 60;
  return `${Math.floor(total / 60)}:${String(s).padStart(2, "0")}`;
}
