import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import PageTransition from "@/components/PageTransition";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Admin · kapas",
  robots: { index: false },
};

const ERRORS: Record<string, string> = {
  state: "The login took too long or came from another tab. Try again.",
  denied: "This account can't open the admin.",
  failed: "Discord didn't answer. Try again.",
  setup: "Login isn't set up on this server yet: ADMIN_DISCORD_ID is missing.",
};

export default function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  return (
    <PageTransition>
      <main
        data-surface="night"
        className="on-night @container flex min-h-svh flex-col justify-center bg-night px-page py-28 text-paper"
      >
        {/* The session and the query are read per request, so they sit behind Suspense. */}
        <Suspense fallback={<div className="min-h-[14rem]" />}>
          <LoginForm searchParams={searchParams} />
        </Suspense>
      </main>
    </PageTransition>
  );
}

async function LoginForm({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  if (await getSession()) redirect("/admin");
  const { error } = await searchParams;
  const message = typeof error === "string" && Object.hasOwn(ERRORS, error) ? ERRORS[error] : null;

  return (
    <div className="max-w-[40rem]">
      <h1 className="text-[clamp(1.75rem,3.4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.015em] wdth-118">Admin</h1>
      {message && (
        <p role="alert" className="mt-3 max-w-[46ch] text-dim-night">
          {message}
        </p>
      )}
      <p className="mt-8 text-[1.125rem] font-medium wdth-112">
        {/* A plain link: the route sets the state cookie and redirects, so no client code is needed. */}
        <a href="/api/auth/discord" className="sweep-link pb-0.5 text-signal-night">
          Continue with Discord
        </a>
      </p>
    </div>
  );
}
