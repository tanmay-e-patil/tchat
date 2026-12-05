import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import {
  drizzle as drizzlePg,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { shouldUseNodePostgres } from "@/lib/env-guards";

const globalForDb = globalThis as unknown as {
  __tchatPgPool?: Pool;
};

let activePgPool: Pool | null = null;
let cachedDb: NodePgDatabase | null = null;
let cachedUrl: string | undefined;

function getDb(): NodePgDatabase {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (cachedDb && cachedUrl === databaseUrl) {
    return cachedDb;
  }

  cachedUrl = databaseUrl;
  if (shouldUseNodePostgres(databaseUrl)) {
    const pool =
      globalForDb.__tchatPgPool ??
      new Pool({
        connectionString: databaseUrl,
        max: Number(process.env.PG_POOL_MAX ?? 10),
      });
    pool.on("error", () => {
      // Prevent unhandled 'error' events on idle clients when Postgres restarts or drops a temp DB.
    });
    activePgPool = pool;
    if (process.env.NODE_ENV !== "production") {
      globalForDb.__tchatPgPool = pool;
    }
    cachedDb = drizzlePg(pool);
    return cachedDb;
  }

  cachedDb = drizzleNeon(databaseUrl) as unknown as NodePgDatabase;
  return cachedDb;
}

export async function closeDb(): Promise<void> {
  cachedDb = null;
  cachedUrl = undefined;
  if (activePgPool) {
    const pool = activePgPool;
    activePgPool = null;
    if (globalForDb.__tchatPgPool === pool) {
      delete globalForDb.__tchatPgPool;
    }
    await pool.end();
  }
}

export const db: NodePgDatabase = new Proxy({} as NodePgDatabase, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
