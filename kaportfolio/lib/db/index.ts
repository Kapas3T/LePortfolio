import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/server/env";
import * as schema from "./schema";

type Handle = { client: postgres.Sql; db: PostgresJsDatabase<typeof schema> };
const g = globalThis as unknown as { __cxDb?: Handle };

export function getDb() {
  if (!g.__cxDb) {
    const client = postgres(env.databaseUrl);
    g.__cxDb = { client, db: drizzle(client, { schema }) };
  }
  return g.__cxDb.db;
}

export async function closeDb() {
  const handle = g.__cxDb;
  g.__cxDb = undefined;
  if (handle) await handle.client.end();
}
