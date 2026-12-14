import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema/index.js";
import * as relations from "./relations/index.js";

const fullSchema = { ...schema, ...relations };

export type AppDatabase =
  | NeonDatabase<typeof fullSchema>
  | NodePgDatabase<typeof fullSchema>;

let cachedDb: AppDatabase | null = null;
let cachedConnectionString: string | null = null;

function readEnv(key: string): string | undefined {
  const netlifyGlobal = (globalThis as { Netlify?: { env?: { get(k: string): string | undefined } } }).Netlify;
  if (netlifyGlobal?.env?.get) {
    const val = netlifyGlobal.env.get(key);
    if (val) return val;
  }
  return process.env[key];
}

function isNeonUrl(url: string): boolean {
  return url.includes("neon.tech") || url.includes("neon-");
}

export function getDb(): AppDatabase {
  if (cachedDb) return cachedDb;

  const connectionString = readEnv("DATABASE_URL");
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL environment variable is not set. Configure your Neon PostgreSQL connection string."
    );
  }

  cachedConnectionString = connectionString;

  if (isNeonUrl(connectionString)) {
    if (typeof globalThis.WebSocket !== "undefined") {
      neonConfig.webSocketConstructor = globalThis.WebSocket;
    }
    const pool = new NeonPool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 10000,
    });
    cachedDb = drizzleNeon(pool, { schema: fullSchema });
    return cachedDb;
  }

  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
  });
  cachedDb = drizzleNodePg(pool, { schema: fullSchema });
  return cachedDb;
}

/**
 * Allows automated integration tests to inject an isolated PostgreSQL (e.g. PGlite) instance
 * without hitting external networks.
 */
export function setTestDb(db: AppDatabase | null): void {
  cachedDb = db;
}

export async function checkDatabaseConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  driver: string;
  error?: string;
}> {
  const start = Date.now();
  try {
    const db = getDb();
    await db.execute(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (await import("drizzle-orm")).sql`SELECT 1 AS ok` as any
    );
    return {
      ok: true,
      latencyMs: Date.now() - start,
      driver: cachedConnectionString && isNeonUrl(cachedConnectionString)
        ? "neon-serverless-pool"
        : "postgres-pool",
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      driver: "unknown",
      error: err instanceof Error ? err.message : "Database connection failed",
    };
  }
}
