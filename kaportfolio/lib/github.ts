import { cacheLife } from "next/cache";

/*
  Everything the code page shows, fetched from GitHub on the server and cached for an hour.
  No token is needed: three public API calls plus the public contributions calendar.
  Set GITHUB_TOKEN in the environment to raise GitHub's rate limit (60 to 5,000 calls an hour).
*/

export const GITHUB_USER = "Kapas3T";
const API = "https://api.github.com";

export type Day = { date: string; count: number; level: number };

export type Project = {
  name: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  stars: number;
  pushedAt: string;
};

export type Commit = { sha: string; message: string; repo: string; date: string; url: string };

export type GitHubData = {
  ok: boolean;
  fetchedAt: string;
  profile: {
    login: string;
    name: string;
    avatarUrl: string;
    url: string;
    bio: string | null;
    location: string | null;
    followers: number;
    since: number;
  } | null;
  projects: Project[];
  stars: number;
  languages: { name: string; projects: number }[];
  commits: Commit[];
  totalCommits: number;
  /** Commits per hour of the day, in the committer's own time zone. */
  hours: number[];
  calendar: {
    /** Columns of seven days, Monday first. Padding before the first day and after today is null. */
    weeks: (Day | null)[][];
    months: { label: string; col: number }[];
    total: number;
    activeDays: number;
    longestStreak: number;
    currentStreak: number;
    busiest: Day | null;
    busiestWeekday: string | null;
  } | null;
};

type ApiUser = {
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  location: string | null;
  followers: number;
  created_at: string;
};

type ApiRepo = {
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  stargazers_count: number;
  fork: boolean;
  pushed_at: string;
};

type ApiCommitSearch = {
  total_count: number;
  items: {
    sha: string;
    html_url: string;
    commit: { message: string; author: { date: string } };
    repository: { name: string };
  }[];
};

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "kapas-portfolio",
  };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API}${path}`, { headers: headers() });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Monday = 0 … Sunday = 6, from a YYYY-MM-DD date. */
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * GitHub's REST API has no contributions calendar, so read the public one
 * (the same HTML github.com shows on a profile). Returns null if its markup changes.
 */
async function getDays(): Promise<Day[] | null> {
  let html: string;
  try {
    const res = await fetch(`https://github.com/users/${GITHUB_USER}/contributions`, {
      headers: { "User-Agent": "kapas-portfolio" },
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }

  const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
  const counts = new Map<string, number>();
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const n = /^([\d,]+)/.exec(m[2].trim());
    counts.set(m[1], n ? Number(n[1].replace(/,/g, "")) : 0);
  }

  const days: Day[] = [];
  for (const m of html.matchAll(/<td\b[^>]*\bContributionCalendar-day\b[^>]*>/g)) {
    const date = attr(m[0], "data-date");
    const id = attr(m[0], "id");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    days.push({ date, count: (id && counts.get(id)) || 0, level: Number(attr(m[0], "data-level") ?? 0) });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return days.length ? days : null;
}

function summarise(days: Day[]): NonNullable<GitHubData["calendar"]> {
  const weeks: (Day | null)[][] = [];
  let week: (Day | null)[] = new Array(weekday(days[0].date)).fill(null);
  for (const d of days) {
    week.push(d);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push([...week, ...new Array(7 - week.length).fill(null)]);

  // A month label sits over the first column that starts in that month.
  const months: { label: string; col: number }[] = [];
  let lastMonth = -1;
  weeks.forEach((w, col) => {
    const first = w.find((d) => d !== null);
    if (!first) return;
    const month = Number(first.date.slice(5, 7)) - 1;
    if (month !== lastMonth) {
      if (!months.length || col - months[months.length - 1].col >= 3) months.push({ label: MONTHS[month], col });
      lastMonth = month;
    }
  });

  let longest = 0;
  let run = 0;
  for (const d of days) {
    run = d.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // Today still counts as part of a streak until it is over.
  let i = days.length - 1;
  if (days[i].count === 0) i--;
  let current = 0;
  while (i >= 0 && days[i].count > 0) {
    current++;
    i--;
  }

  const byWeekday = new Array(7).fill(0);
  for (const d of days) byWeekday[weekday(d.date)] += d.count;
  const top = byWeekday.indexOf(Math.max(...byWeekday));
  const busiest = days.reduce<Day | null>((best, d) => (d.count > (best?.count ?? 0) ? d : best), null);

  return {
    weeks,
    months,
    total: days.reduce((sum, d) => sum + d.count, 0),
    activeDays: days.filter((d) => d.count > 0).length,
    longestStreak: longest,
    currentStreak: current,
    busiest,
    busiestWeekday: byWeekday[top] > 0 ? WEEKDAYS[top] : null,
  };
}

export async function getGitHub(): Promise<GitHubData> {
  "use cache";

  const [user, repos, search, days] = await Promise.all([
    getJson<ApiUser>(`/users/${GITHUB_USER}`),
    getJson<ApiRepo[]>(`/users/${GITHUB_USER}/repos?sort=pushed&per_page=100`),
    getJson<ApiCommitSearch>(`/search/commits?q=author:${GITHUB_USER}&sort=author-date&order=desc&per_page=100`),
    getDays(),
  ]);

  // Keep a failed fetch for minutes, not an hour, so the page recovers quickly.
  if (user && repos) cacheLife("hours");
  else cacheLife("minutes");

  // Own work only: no forks, and not the profile README repository.
  const own = (repos ?? []).filter((r) => !r.fork && r.name.toLowerCase() !== GITHUB_USER.toLowerCase());

  const languageCounts = new Map<string, number>();
  for (const r of own) if (r.language) languageCounts.set(r.language, (languageCounts.get(r.language) ?? 0) + 1);

  const hours = new Array(24).fill(0);
  for (const item of search?.items ?? []) {
    // The date keeps the committer's offset ("…T18:41:11.000+01:00"), so this is their local hour.
    const h = Number(item.commit.author.date.slice(11, 13));
    if (h >= 0 && h < 24) hours[h]++;
  }

  return {
    ok: Boolean(user && repos),
    fetchedAt: new Date().toISOString(),
    profile: user
      ? {
          login: user.login,
          name: user.name || user.login,
          avatarUrl: user.avatar_url,
          url: user.html_url,
          bio: user.bio,
          location: user.location,
          followers: user.followers,
          since: Number(user.created_at.slice(0, 4)),
        }
      : null,
    projects: own.map((r) => ({
      name: r.name,
      description: r.description?.trim() || null,
      url: r.html_url,
      homepage: r.homepage || null,
      language: r.language,
      stars: r.stargazers_count,
      pushedAt: r.pushed_at,
    })),
    stars: own.reduce((sum, r) => sum + r.stargazers_count, 0),
    languages: [...languageCounts.entries()]
      .map(([name, projects]) => ({ name, projects }))
      .sort((a, b) => b.projects - a.projects || a.name.localeCompare(b.name)),
    commits: (search?.items ?? []).slice(0, 6).map((item) => ({
      sha: item.sha,
      message: item.commit.message.split("\n")[0],
      repo: item.repository.name,
      date: item.commit.author.date,
      url: item.html_url,
    })),
    totalCommits: search?.total_count ?? 0,
    hours,
    calendar: days ? summarise(days) : null,
  };
}
