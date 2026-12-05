import { Pool } from "pg";
import {
  DEFAULT_DEV_DATABASE_URL,
  DEV_USER_ID,
  seedDevDatabase,
} from "../src/lib/db/devseed";

const EXTRA_THREADS = Number(process.env.PERF_EXTRA_THREADS ?? 400);
const CONCURRENCY = Number(process.env.PERF_CONCURRENCY ?? 10);
const ITERATIONS = Number(process.env.PERF_ITERATIONS ?? 60);
const LIST_P99_BUDGET_MS = Number(process.env.PERF_LIST_P99_MS ?? 75);
const SEARCH_P99_BUDGET_MS = Number(process.env.PERF_SEARCH_P99_MS ?? 75);
const USAGE_P99_BUDGET_MS = Number(process.env.PERF_USAGE_P99_MS ?? 75);

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx] ?? 0;
}

async function measureConcurrent(
  total: number,
  concurrency: number,
  fn: (index: number) => Promise<void>
): Promise<number[]> {
  const latencies: number[] = [];
  let cursor = 0;

  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= total) return;
      const t0 = performance.now();
      await fn(i);
      latencies.push(performance.now() - t0);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return latencies;
}

const baseUrl = process.env.DATABASE_URL ?? DEFAULT_DEV_DATABASE_URL;
const adminUrl = new URL(baseUrl);
const tempDbName = `tchat_perf_${Date.now()}`;
const tempUrl = new URL(baseUrl);
tempUrl.pathname = `/${tempDbName}`;

const adminPool = new Pool({ connectionString: adminUrl.toString(), max: 2 });

try {
  console.log(`[perfcheck] Creating isolated database ${tempDbName}...`);
  await adminPool.query(`CREATE DATABASE ${tempDbName}`);

  const seeded = await seedDevDatabase({
    databaseUrl: tempUrl.toString(),
    extra: EXTRA_THREADS,
  });
  console.log(
    `[perfcheck] Seeded ${seeded.chats} chats and ${seeded.messages} messages in isolated DB.`
  );

  // Point app modules at the isolated temporary database before importing them.
  process.env.DATABASE_URL = tempUrl.toString();
  process.env.DB_DRIVER = "pg";

  const { closeDb } = await import("../src/lib/db/db");
  const { listChats } = await import("../src/lib/chat/list");
  const { getChatUsage } = await import("../src/lib/usage/quota");
  const { getMetricsSnapshot } = await import(
    "../src/lib/observability/metrics"
  );

  // Warm up all pool connections & Postgres buffer cache before timing.
  const warmupPages = await Promise.all(
    Array.from({ length: CONCURRENCY }, () => listChats({ userId: DEV_USER_ID }))
  );
  const firstPage = warmupPages[0];
  if (!firstPage || firstPage.chats.length === 0 || !firstPage.nextCursor) {
    throw new Error("Expected paginated seeded chats in perf database");
  }
  await getChatUsage(DEV_USER_ID);

  const listLatencies = await measureConcurrent(
    ITERATIONS,
    CONCURRENCY,
    async (i) => {
      const page = await listChats({
        userId: DEV_USER_ID,
        cursor: i % 2 === 0 ? null : firstPage.nextCursor,
      });
      if (page.chats.length === 0) throw new Error("Empty chat page");
    }
  );

  const searchLatencies = await measureConcurrent(
    ITERATIONS,
    CONCURRENCY,
    async (i) => {
      const q = i % 2 === 0 ? "Synthetic perf thread #01" : "100%_";
      const page = await listChats({ userId: DEV_USER_ID, query: q });
      if (page.chats.length === 0) throw new Error(`Empty search for ${q}`);
    }
  );

  const usageLatencies = await measureConcurrent(
    ITERATIONS,
    CONCURRENCY,
    async () => {
      const usage = await getChatUsage(DEV_USER_ID);
      if (usage.limit <= 0) throw new Error("Invalid usage limit");
    }
  );

  const report = [
    {
      name: "listChats (page 1 & cursor)",
      p50: percentile(listLatencies, 50),
      p95: percentile(listLatencies, 95),
      p99: percentile(listLatencies, 99),
      budget: LIST_P99_BUDGET_MS,
    },
    {
      name: "listChats (ILIKE search)",
      p50: percentile(searchLatencies, 50),
      p95: percentile(searchLatencies, 95),
      p99: percentile(searchLatencies, 99),
      budget: SEARCH_P99_BUDGET_MS,
    },
    {
      name: "getChatUsage (quota read)",
      p50: percentile(usageLatencies, 50),
      p95: percentile(usageLatencies, 95),
      p99: percentile(usageLatencies, 99),
      budget: USAGE_P99_BUDGET_MS,
    },
  ];

  console.log("\nTChat Performance / SLO Check");
  console.log("=".repeat(78));
  console.log(
    `${"Endpoint / Query".padEnd(32)} ${"p50 ms".padStart(10)} ${"p95 ms".padStart(10)} ${"p99 ms".padStart(10)} ${"SLO ms".padStart(10)}`
  );
  console.log("-".repeat(78));
  let failed = false;
  for (const row of report) {
    const status = row.p99 <= row.budget ? "OK" : "FAIL";
    if (status === "FAIL") failed = true;
    console.log(
      `${row.name.padEnd(32)} ${row.p50.toFixed(2).padStart(10)} ${row.p95.toFixed(2).padStart(10)} ${row.p99.toFixed(2).padStart(10)} ${`${row.budget} (${status})`.padStart(12)}`
    );
  }
  console.log("=".repeat(78));

  const metrics = getMetricsSnapshot();
  console.log(
    `[perfcheck] Metrics check: chatList.ok=${metrics.chatList.ok}, chatList.error=${metrics.chatList.error}`
  );
  if (metrics.chatList.ok < ITERATIONS * 2 || metrics.chatList.error > 0) {
    throw new Error("Unexpected metrics counter values");
  }

  if (failed) {
    throw new Error("One or more SLO latency budgets were exceeded");
  }
  await closeDb();
} finally {
  const { closeDb } = await import("../src/lib/db/db").catch(() => ({
    closeDb: async () => {},
  }));
  await closeDb().catch(() => {});
  console.log(`[perfcheck] Dropping isolated database ${tempDbName}...`);
  await adminPool
    .query(`DROP DATABASE IF EXISTS ${tempDbName} WITH (FORCE)`)
    .catch((err) => {
      console.error(`[perfcheck] Failed to drop ${tempDbName}:`, err);
    });
  await adminPool.end();
}
