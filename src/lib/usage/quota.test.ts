import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { SQL } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SQLWrapper } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sql";
import type { LimitErrorBody } from "./contract";

type Executor = { execute(query: SQLWrapper): Promise<unknown> };

let executor: Executor = {
  execute: () => Promise.reject(new Error("no database configured")),
};

mock.module("@/lib/db/db", () => ({
  db: { execute: (query: SQLWrapper) => executor.execute(query) },
}));

const { reserve, getChatUsage } = await import("./quota");

async function denial(result: Awaited<ReturnType<typeof reserve>>) {
  if (result.ok) throw new Error("expected a denial");
  const { response } = result;
  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json()) as LimitErrorBody,
  };
}

describe("neon-http row shape", () => {
  test("a denial parses Postgres text timestamps from a { rows } result", async () => {
    executor = {
      execute: async () => ({
        rows: [
          {
            burst_ok: true,
            daily_ok: false,
            daily_window_start: "2026-12-03 17:00:00+00",
            daily_reset_at: "2026-12-04 17:00:00+00",
            burst_reset_at: "2026-12-04 16:59:00+00",
            now: "2026-12-04 11:58:29.5-05",
          },
        ],
      }),
    };
    const { status, headers, body } = await denial(await reserve("u", "chat"));
    expect(status).toBe(429);
    expect(headers.get("Retry-After")).toBe("91");
    expect(body).toMatchObject({
      code: "USAGE_LIMIT_EXCEEDED",
      limit: 5,
      retryAfter: 91,
      resetAt: "2026-12-04T17:00:00.000Z",
    });
  });

  test("usage parses a string count and string timestamps", async () => {
    executor = {
      execute: async () => ({
        rows: [
          {
            used: "3",
            period_start: "2026-12-03 17:00:00+00",
            reset_at: "2026-12-04 17:00:00+00",
            now: "2026-12-04 09:15:00.123456+00",
          },
        ],
      }),
    };
    expect(await getChatUsage("u")).toEqual({
      used: 3,
      limit: 5,
      remaining: 2,
      periodStart: "2026-12-03T17:00:00.000Z",
      resetAt: "2026-12-04T17:00:00.000Z",
      now: "2026-12-04T09:15:00.123Z",
    });
  });
});

const dockerAvailable = Bun.spawnSync(["docker", "info"]).exitCode === 0;

describe.skipIf(!dockerAvailable)("quota against real Postgres", () => {
  let containerId = "";
  let admin: SQL;
  let pool: SQL;

  const docker = (...args: string[]) => {
    const out = Bun.spawnSync(["docker", ...args]);
    if (out.exitCode !== 0) throw new Error(out.stderr.toString());
    return out.stdout.toString().trim();
  };

  const applyMigration = async (file: string) => {
    const text = readFileSync(join(import.meta.dir, "../../../drizzle", file), "utf8");
    for (const statement of text.split("--> statement-breakpoint")) {
      if (statement.trim()) await admin.unsafe(statement);
    }
  };

  const row = async (userId: string, bucket: string) => {
    const [r] = await admin`
      SELECT window_start, used FROM usage_counter
      WHERE user_id = ${userId} AND bucket = ${bucket}::usage_bucket`;
    return r as { window_start: Date; used: number };
  };

  beforeAll(
    async () => {
      containerId = docker(
        "run", "--rm", "-d",
        "-p", "127.0.0.1::5432",
        "-e", "POSTGRES_PASSWORD=quota",
        "postgres:16",
        "-c", "timezone=America/Chicago",
      );
      const port = docker("port", containerId, "5432").split(":").at(-1);
      const url = `postgres://postgres:quota@127.0.0.1:${port}/postgres`;

      for (let attempt = 0; ; attempt++) {
        try {
          admin = new SQL({ url, max: 1 });
          await admin`SELECT 1`;
          break;
        } catch (error) {
          await admin?.close().catch(() => {});
          if (attempt > 60) throw error;
          await Bun.sleep(500);
        }
      }
      pool = new SQL({ url, max: 50 });
      executor = drizzle({ client: pool });

      await applyMigration("0000_shiny_nightmare.sql");
      await admin`
        INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
        SELECT 'u' || i, 'U', 'u' || i || '@x', false, now(), now()
        FROM generate_series(1, 10) i`;
      const [{ id: chatId }] = await admin`
        INSERT INTO chats (user_id) VALUES ('u10') RETURNING id`;
      await admin`
        INSERT INTO messages (chat_id, content, user_id, role, created_at) VALUES
          (${chatId}, 'a', 'u10', 'user', now() AT TIME ZONE 'UTC'),
          (${chatId}, 'b', 'u10', 'assistant', now() AT TIME ZONE 'UTC'),
          (${chatId}, 'c', 'u10', 'user', (now() - interval '2 days') AT TIME ZONE 'UTC')`;
      await applyMigration("0001_usage_counter.sql");
    },
    { timeout: 120_000 },
  );

  afterAll(async () => {
    await pool?.close();
    await admin?.close();
    if (containerId) docker("rm", "-f", containerId);
  });

  test("the migration backfills today's user messages into chat usage", async () => {
    expect((await getChatUsage("u10")).used).toBe(1);
  });

  test("40 parallel chat reserves admit 5, deny 5 on the daily cap and 30 on burst", async () => {
    const results = await Promise.all(
      Array.from({ length: 40 }, () => reserve("u1", "chat")),
    );
    const denials = await Promise.all(results.filter((r) => !r.ok).map(denial));
    const daily = denials.filter((d) => d.body.code === "USAGE_LIMIT_EXCEEDED");
    const burst = denials.filter((d) => d.body.code === "RATE_LIMITED");

    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(daily).toHaveLength(5);
    expect(burst).toHaveLength(30);

    for (const d of denials) {
      const retryAfter = Number(d.headers.get("Retry-After"));
      expect(d.status).toBe(429);
      expect(retryAfter).toBeGreaterThanOrEqual(1);
      expect(d.body.retryAfter).toBe(retryAfter);
      expect(d.headers.get("RateLimit-Reset")).toBe(String(retryAfter));
      expect(d.headers.get("RateLimit-Remaining")).toBe("0");
      expect(d.headers.get("Cache-Control")).toBe("no-store");
    }
    for (const d of daily) {
      expect(d.headers.get("RateLimit-Limit")).toBe("5");
      expect(new Date(d.body.resetAt).getUTCHours()).toBe(17);
      expect(Number(d.headers.get("Retry-After"))).toBeLessThanOrEqual(86_400);
    }
    for (const d of burst) {
      expect(d.headers.get("RateLimit-Limit")).toBe("10");
      expect(Number(d.headers.get("Retry-After"))).toBeLessThanOrEqual(60);
    }
    expect(await getChatUsage("u1")).toMatchObject({ used: 5, limit: 5, remaining: 0 });
  });

  test("usage survives deleting the chat", async () => {
    expect((await reserve("u2", "chat")).ok).toBe(true);
    const [{ id }] = await admin`INSERT INTO chats (user_id) VALUES ('u2') RETURNING id`;
    await admin`INSERT INTO messages (chat_id, content, user_id, role) VALUES (${id}, 'hi', 'u2', 'user')`;
    await admin`DELETE FROM chats WHERE id = ${id}`;
    expect((await getChatUsage("u2")).used).toBe(1);
  });

  test("a refund returns one slot and a second refund is a no-op", async () => {
    const first = await reserve("u3", "chat");
    await reserve("u3", "chat");
    if (!first.ok) throw new Error("expected admission");
    await first.reservation.refund();
    expect((await getChatUsage("u3")).used).toBe(1);
    await first.reservation.refund();
    expect((await getChatUsage("u3")).used).toBe(1);
  });

  test("a row from an older window reads as 0 and the next reserve restarts at 1", async () => {
    for (let i = 0; i < 5; i++) await reserve("u4", "chat");
    await admin`
      UPDATE usage_counter SET window_start = window_start - interval '1 day'
      WHERE user_id = 'u4' AND bucket = 'chat_daily'`;
    expect((await getChatUsage("u4")).used).toBe(0);
    expect((await reserve("u4", "chat")).ok).toBe(true);
    expect((await getChatUsage("u4")).used).toBe(1);
  });

  test("a refund for an older window leaves the newer window untouched", async () => {
    const reserved = await reserve("u5", "chat");
    if (!reserved.ok) throw new Error("expected admission");
    await admin`
      UPDATE usage_counter SET window_start = window_start + interval '1 day', used = 3
      WHERE user_id = 'u5' AND bucket = 'chat_daily'`;
    await reserved.reservation.refund();
    expect((await row("u5", "chat_daily")).used).toBe(3);
  });

  test("a reserve from an older window counts against a newer row without resetting it", async () => {
    await reserve("u6", "chat");
    await admin`
      UPDATE usage_counter SET window_start = window_start + interval '1 day', used = 2
      WHERE user_id = 'u6' AND bucket = 'chat_daily'`;
    const before = await row("u6", "chat_daily");
    expect((await reserve("u6", "chat")).ok).toBe(true);
    const after = await row("u6", "chat_daily");
    expect(after.window_start.getTime()).toBe(before.window_start.getTime());
    expect(after.used).toBe(3);
  });

  test("title and chat reserves share one burst bucket", async () => {
    for (let i = 0; i < 5; i++) expect((await reserve("u7", "chat")).ok).toBe(true);
    for (let i = 0; i < 5; i++) expect((await reserve("u7", "title")).ok).toBe(true);
    const { body } = await denial(await reserve("u7", "title"));
    expect(body.code).toBe("RATE_LIMITED");
  });

  test("titles have their own daily cap of 20, separate from chat", async () => {
    const clearBurst = () => admin`
      UPDATE usage_counter SET window_start = window_start - interval '1 minute'
      WHERE user_id = 'u8' AND bucket = 'burst'`;
    for (let i = 0; i < 20; i++) {
      if (i % 10 === 0) await clearBurst();
      expect((await reserve("u8", "title")).ok).toBe(true);
    }
    await clearBurst();
    const { headers, body } = await denial(await reserve("u8", "title"));
    expect(body.code).toBe("USAGE_LIMIT_EXCEEDED");
    expect(headers.get("RateLimit-Limit")).toBe("20");
    expect((await reserve("u8", "chat")).ok).toBe(true);
  });
});
