import { PHASE_PRODUCTION_BUILD } from "next/constants";

/** Runs once when a server starts: migrates the database, then resumes interrupted audio processing. Never during `next build`. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return;
  const { runMigrations } = await import("@/lib/db/migrate");
  const { resumeProcessing } = await import("@/lib/cx/queue");
  await runMigrations();
  resumeProcessing().catch((e) => console.error("cx: resuming processing failed", e));
}
