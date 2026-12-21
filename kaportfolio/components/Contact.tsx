import Link from "next/link";
import { getCalendar } from "@/lib/calendar";

const EMAIL = "contact@kapas3t.com";

const socials = [
  { name: "Spotify", href: "https://open.spotify.com/artist/33oFSn27XZupc8A5OYmm9l" },
  { name: "SoundCloud", href: "https://soundcloud.com/glazxr" },
  { name: "GitHub", href: "https://github.com/Kapas3T" },
  { name: "Instagram", href: "https://www.instagram.com/victordiserens/" },
  { name: "X", href: "https://x.com/Kapas3T" },
];

export default async function Contact() {
  const { year } = await getCalendar();
  return (
    <section
      id="contact"
      data-surface="night"
      className="on-night flex min-h-svh flex-col justify-between bg-night px-page pt-32 pb-8 text-paper md:pt-44"
    >
      <div>
        <h2 className="max-w-[14ch] text-[clamp(2.75rem,8vw,8.5rem)] leading-[0.92] font-bold tracking-[-0.02em] wdth-118">
          Got a project, a beat or a bug?
        </h2>
        <a
          href={`mailto:${EMAIL}`}
          className="sweep-link mt-10 inline-block pb-1 text-[clamp(1.375rem,2.6vw,2.25rem)] font-medium text-signal-night wdth-112"
        >
          {EMAIL}
        </a>
      </div>

      <footer className="mt-24">
        <ul className="flex flex-wrap gap-x-8 gap-y-3 text-[1.0625rem] font-medium wdth-112">
          {socials.map(({ name, href }) => (
            <li key={name}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors duration-300 hover:text-signal-night"
              >
                {name}
              </a>
            </li>
          ))}
        </ul>
        {/* The hero's signal, finally at rest. */}
        <div aria-hidden className="mt-10 h-px bg-signal-night" />
        <div className="mt-5 flex justify-between text-[0.9375rem] text-dim-night">
          <p>© {year} kapas</p>
          <a href="#top" className="transition-colors duration-300 hover:text-paper">
            Back to top
          </a>
        </div>
        {/* The way into the admin: there for whoever looks for it, quiet for everyone else. */}
        <p className="mt-3 text-[0.8125rem] text-dim-night/60">
          <Link href="/admin" prefetch={false} className="transition-colors duration-300 hover:text-paper">
            Admin? - Log in here.
          </Link>
        </p>
      </footer>
    </section>
  );
}
