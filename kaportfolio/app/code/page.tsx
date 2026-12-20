import type { Metadata } from "next";
import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import Contact from "@/components/Contact";
import InView from "@/components/InView";
import PageTransition from "@/components/PageTransition";
import TimeAgo from "@/components/TimeAgo";
import ContributionCalendar from "@/components/code/ContributionCalendar";
import CountUp from "@/components/code/CountUp";
import HourChart from "@/components/code/HourChart";
import { getGitHub, GITHUB_USER } from "@/lib/github";

const description = "The code stuff of kapas: projects, contributions and habits, live from GitHub.";

export const metadata: Metadata = {
  title: "Kapas3T",
  description,
  // Replaces the layout's openGraph whole; the preview image is still inherited.
  openGraph: { title: "Kapas3T", description, siteName: "kapas", type: "website" },
};

const PROJECTS_SHOWN = 6;
const LANGUAGES_SHOWN = 6;
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const dayMonth = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS_LONG[Number(date.slice(5, 7)) - 1]}`;
const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

function rhythm(hours: number[]) {
  const total = hours.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const peak = hours.indexOf(Math.max(...hours));
  const persona = peak >= 22 || peak < 5 ? "Night owl" : peak < 10 ? "Early bird" : peak < 18 ? "Daytime coder" : "Evening coder";
  return { total, peak, persona };
}

export default async function CodePage() {
  const data = await getGitHub();
  const { profile, calendar } = data;
  const latest = data.projects.slice(0, PROJECTS_SHOWN);
  const languages = data.languages.slice(0, LANGUAGES_SHOWN);
  const otherLanguages = data.languages.slice(LANGUAGES_SHOWN).reduce((sum, l) => sum + l.projects, 0);
  const maxLanguage = Math.max(1, otherLanguages, ...data.languages.map((l) => l.projects));
  const habits = rhythm(data.hours);
  const profileUrl = profile?.url ?? `https://github.com/${GITHUB_USER}`;

  return (
    <PageTransition>
      <main>
        {/* Header: picture, name, and where the numbers come from. */}
        <section data-surface="day" className="px-page pt-32 md:pt-40">
          <InView className="flex items-end gap-[0.14em] text-[clamp(3rem,12.5vw,13rem)] leading-[0.8] font-extrabold tracking-[-0.01em]">
            {profile && (
              <Image
                src={profile.avatarUrl}
                alt={`${profile.name}'s GitHub profile picture`}
                width={240}
                height={240}
                priority
                className="pop mb-[0.26em] size-[0.72em] shrink-0 rounded-full bg-[var(--cal-0)] object-cover [--d:2]"
              />
            )}
            <h1 aria-label="Kapas3T" className="flex">
              {[..."Kapas3T"].map((ch, i) => (
                <span key={i} aria-hidden className="hero-clip">
                  <span className="hero-rise" style={{ "--i": i } as CSSProperties}>
                    {ch}
                  </span>
                </span>
              ))}
            </h1>
          </InView>

          <div className="mt-6 grid gap-6 md:mt-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <p className="intro-fade max-w-[30ch] text-[clamp(1.25rem,2.1vw,1.875rem)] leading-[1.18] font-medium tracking-[-0.01em] wdth-112 [--intro-delay:0.7s]">
              All the code stuff. Projects, contributions and habits, pulled live from GitHub.
            </p>
            <div className="intro-fade flex flex-col gap-1 md:items-end [--intro-delay:0.9s]">
              <a
                href={profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sweep-link self-start pb-0.5 text-[1.0625rem] font-medium text-signal wdth-112 md:self-end"
              >
                Open GitHub profile
              </a>
              <p className="text-[0.9375rem] text-dim-day">
                Synced <TimeAgo iso={data.fetchedAt} />, refreshed every hour
              </p>
            </div>
          </div>

          {!data.ok && (
            <p className="mt-10 max-w-[52ch] border-l-2 border-signal pl-4 text-dim-day">
              GitHub didn&apos;t answer this time, so some numbers are missing. The page asks again within a few minutes.
            </p>
          )}

          {/* The four headline numbers. */}
          <InView className="mt-14 md:mt-20">
            <dl className="grid grid-cols-2 border-t border-ink/15 md:grid-cols-4">
              <Stat label="Contributions in the last year" value={calendar?.total ?? 0} />
              <Stat label="Public commits" value={data.totalCommits} />
              <Stat label="Projects" value={data.projects.length} />
              <Stat label="Stars earned" value={data.stars} />
            </dl>
          </InView>
        </section>

        {/* Contributions calendar. */}
        {calendar && (
          <section data-surface="day" aria-labelledby="contributions" className="px-page pt-20 md:pt-28">
            <SectionHead id="contributions" title="Contributions">
              {plural(calendar.total, "contribution", "contributions")} in the last year, on{" "}
              {plural(calendar.activeDays, "day", "days")}
            </SectionHead>
            <ContributionCalendar weeks={calendar.weeks} months={calendar.months} total={calendar.total} />
            <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
              <Fact label="Current streak" value={plural(calendar.currentStreak, "day", "days")} />
              <Fact label="Longest streak" value={plural(calendar.longestStreak, "day", "days")} />
              <Fact
                label={
                  calendar.busiest
                    ? `Busiest day, ${plural(calendar.busiest.count, "contribution", "contributions")}`
                    : "Busiest day"
                }
                value={calendar.busiest ? dayMonth(calendar.busiest.date) : "None yet"}
              />
              <Fact label="Favourite day" value={calendar.busiestWeekday ?? "None yet"} />
            </dl>
          </section>
        )}

        {/* Latest projects, most recently pushed first. */}
        {latest.length > 0 && (
          <section data-surface="day" aria-labelledby="projects" className="px-page pt-24 md:pt-32">
            <SectionHead
              id="projects"
              title="Latest projects"
              action={
                <a
                  href={`${profileUrl}?tab=repositories`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sweep-link pb-0.5 font-medium text-signal wdth-112"
                >
                  See all {data.projects.length} on GitHub
                </a>
              }
            />
            <ul className="work-list border-b border-ink/15">
              {latest.map((p) => (
                <li key={p.name}>
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="work-row grid gap-x-10 gap-y-2 border-t border-ink/15 py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)_10rem] md:items-baseline md:py-8"
                  >
                    <span className="work-name text-[clamp(1.5rem,2.7vw,2.625rem)] leading-[1] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
                      {p.name}
                    </span>
                    <span className="max-w-[46ch] text-dim-day">{p.description ?? "No description yet."}</span>
                    <span className="flex flex-wrap gap-x-4 text-[0.9375rem] text-dim-day md:flex-col md:items-end md:text-right">
                      <span className="text-ink">{p.language ?? "No main language"}</span>
                      <span>
                        Updated <TimeAgo iso={p.pushedAt} />
                      </span>
                      {p.stars > 0 && <span>{plural(p.stars, "star", "stars")}</span>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Habits: when the commits land, and in which languages the projects are written. */}
        <section data-surface="day" className="grid gap-20 px-page pt-24 md:grid-cols-2 md:gap-16 md:pt-32">
          {habits && (
            <div>
              <SectionHead id="rhythm" title="When I code">
                From my last {plural(habits.total, "public commit", "public commits")}, in my own time zone
              </SectionHead>
              <p className="-mt-2 mb-12 text-[clamp(1.75rem,3vw,2.75rem)] leading-[1.05] font-semibold tracking-[-0.015em] wdth-118">
                {habits.persona}. Most commits land between {hour(habits.peak)} and {hour((habits.peak + 1) % 24)}.
              </p>
              <HourChart hours={data.hours} />
            </div>
          )}

          {languages.length > 0 && (
            <div>
              <SectionHead id="languages" title="Languages">
                Main language of each of my {plural(data.projects.length, "project", "projects")}
              </SectionHead>
              <InView>
                <ul className="space-y-5">
                  {languages.map((l, i) => (
                    <LanguageRow key={l.name} name={l.name} count={l.projects} max={maxLanguage} index={i} />
                  ))}
                  {otherLanguages > 0 && (
                    <LanguageRow name="Other" count={otherLanguages} max={maxLanguage} index={languages.length} />
                  )}
                </ul>
              </InView>
            </div>
          )}
        </section>

        {/* The latest commits, newest first. */}
        {data.commits.length > 0 && (
          <section data-surface="day" aria-labelledby="commits" className="px-page pt-24 pb-32 md:pt-32 md:pb-44">
            <SectionHead id="commits" title="Recent commits" />
            <ol className="border-b border-ink/15">
              {data.commits.map((c) => (
                <li key={c.sha}>
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group grid gap-x-10 gap-y-1 border-t border-ink/15 py-5 md:grid-cols-[minmax(0,1fr)_14rem_10rem] md:items-baseline"
                  >
                    <span className="text-[1.125rem] font-medium transition-colors duration-300 group-hover:text-signal">
                      {c.message}
                    </span>
                    <span className="text-dim-day">{c.repo}</span>
                    <span className="text-dim-day md:text-right">
                      <TimeAgo iso={c.date} />
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}

        <Contact />
      </main>
    </PageTransition>
  );
}

function SectionHead({ id, title, children, action }: { id: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 md:mb-10">
      <div>
        <h2 id={id} className="text-[clamp(1.5rem,2.4vw,2.25rem)] font-semibold wdth-112">
          {title}
        </h2>
        {children && <p className="mt-1 text-dim-day">{children}</p>}
      </div>
      {action}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-3 border-b border-ink/15 py-8 pr-4 md:border-b-0 md:py-10 md:not-first:border-l md:not-first:pl-8">
      {/* The value reads first and lines up across the row, so it is shown above its label. */}
      <dt className="order-2 text-[0.9375rem] text-dim-day">{label}</dt>
      <dd className="order-1 text-[clamp(2.75rem,5.5vw,5.25rem)] leading-none font-semibold tracking-[-0.02em] wdth-112">
        <CountUp value={value} />
      </dd>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="order-2 text-[0.9375rem] text-dim-day">{label}</dt>
      <dd className="order-1 text-[1.375rem] font-semibold wdth-112">{value}</dd>
    </div>
  );
}

function LanguageRow({ name, count, max, index }: { name: string; count: number; max: number; index: number }) {
  return (
    <li className="grid grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-4">
      <span className="font-medium">{name}</span>
      <span className="h-3">
        <span
          className="grow-x block h-full rounded-r-[4px] bg-signal"
          style={{ width: `${(count / max) * 100}%`, "--d": index } as CSSProperties}
        />
      </span>
      <span className="text-right text-dim-day tabular-nums">{count}</span>
    </li>
  );
}
