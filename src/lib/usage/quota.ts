import { db } from "@/lib/db/db";
import type { UsageBucket } from "@/lib/db/schema";
import { sql } from "drizzle-orm";
import type { LimitCode, LimitErrorBody, UsageSnapshot } from "./contract";

type Policy = {
  limit: number;
  period: "1 minute" | "1 day";
  origin: string;
};

const isDev = process.env.NODE_ENV === "development";

const POLICY: Record<UsageBucket, Policy> = {
  burst: {
    limit: isDev ? 50 : 10,
    period: "1 minute",
    origin: "2000-01-01T00:00:00Z",
  },
  chat_daily: {
    limit: isDev ? 50 : 5,
    period: "1 day",
    origin: "2000-01-01T17:00:00Z",
  },
  title_daily: {
    limit: isDev ? 50 : 20,
    period: "1 day",
    origin: "2000-01-01T17:00:00Z",
  },
};

export type MeteredAction = "chat" | "title";

const DAILY_BUCKET: Record<MeteredAction, Exclude<UsageBucket, "burst">> = {
  chat: "chat_daily",
  title: "title_daily",
};

export type Reservation = { refund(): Promise<void> };

export type ReserveResult =
  | { ok: true; reservation: Reservation }
  | { ok: false; response: Response };

export async function reserve(
  userId: string,
  action: MeteredAction
): Promise<ReserveResult> {
  const bucket = DAILY_BUCKET[action];
  const burst = POLICY.burst;
  const daily = POLICY[bucket];

  // Burst is checked first and a denied burst never touches the daily row.
  // ON CONFLICT re-evaluates WHERE against the latest committed row, so `used < limit`
  // is a compare-and-increment under parallel requests. An older window_start
  // (a request that read now() just before rollover) never resets a newer row.
  const result = await db.execute(sql`
    WITH w AS (
      SELECT now() AS now,
             date_bin(${burst.period}::interval, now(), ${burst.origin}::timestamptz) AS burst_start,
             date_bin(${daily.period}::interval, now(), ${daily.origin}::timestamptz) AS daily_start
    ),
    burst AS (
      INSERT INTO usage_counter AS c (user_id, bucket, window_start, used)
      SELECT ${userId}, 'burst', w.burst_start, 1 FROM w
      ON CONFLICT (user_id, bucket) DO UPDATE
        SET used = CASE WHEN excluded.window_start > c.window_start THEN 1 ELSE c.used + 1 END,
            window_start = GREATEST(c.window_start, excluded.window_start)
        WHERE excluded.window_start > c.window_start OR c.used < ${burst.limit}::int
      RETURNING 1
    ),
    daily AS (
      INSERT INTO usage_counter AS c (user_id, bucket, window_start, used)
      SELECT ${userId}, ${bucket}::usage_bucket, w.daily_start, 1 FROM w, burst
      ON CONFLICT (user_id, bucket) DO UPDATE
        SET used = CASE WHEN excluded.window_start > c.window_start THEN 1 ELSE c.used + 1 END,
            window_start = GREATEST(c.window_start, excluded.window_start)
        WHERE excluded.window_start > c.window_start OR c.used < ${daily.limit}::int
      RETURNING 1
    )
    SELECT EXISTS (SELECT 1 FROM burst) AS burst_ok,
           EXISTS (SELECT 1 FROM daily) AS daily_ok,
           w.daily_start AS daily_window_start,
           w.daily_start + ${daily.period}::interval AS daily_reset_at,
           w.burst_start + ${burst.period}::interval AS burst_reset_at,
           w.now
    FROM w
  `);
  const row = firstRow(result);
  const now = toDate(row.now);

  if (!toBool(row.burst_ok)) {
    return {
      ok: false,
      response: limitResponse(
        "RATE_LIMITED",
        burst.limit,
        toDate(row.burst_reset_at),
        now
      ),
    };
  }
  if (!toBool(row.daily_ok)) {
    return {
      ok: false,
      response: limitResponse(
        "USAGE_LIMIT_EXCEEDED",
        daily.limit,
        toDate(row.daily_reset_at),
        now
      ),
    };
  }
  return {
    ok: true,
    reservation: makeReservation(
      userId,
      bucket,
      toDate(row.daily_window_start)
    ),
  };
}

export async function getChatUsage(userId: string): Promise<UsageSnapshot> {
  const daily = POLICY.chat_daily;
  // A row from an older window fails the join and reads as 0, so rollover needs no write.
  const result = await db.execute(sql`
    WITH w AS (
      SELECT now() AS now,
             date_bin(${daily.period}::interval, now(), ${daily.origin}::timestamptz) AS period_start
    )
    SELECT COALESCE(c.used, 0) AS used,
           w.period_start,
           w.period_start + ${daily.period}::interval AS reset_at,
           w.now
    FROM w
    LEFT JOIN usage_counter c
      ON c.user_id = ${userId}
     AND c.bucket = 'chat_daily'
     AND c.window_start = w.period_start
  `);
  const row = firstRow(result);
  const used = toInt(row.used);
  return {
    used,
    limit: daily.limit,
    remaining: Math.max(0, daily.limit - used),
    periodStart: toDate(row.period_start).toISOString(),
    resetAt: toDate(row.reset_at).toISOString(),
    now: toDate(row.now).toISOString(),
  };
}

function makeReservation(
  userId: string,
  bucket: UsageBucket,
  windowStart: Date
): Reservation {
  let refunded = false;
  return {
    async refund() {
      if (refunded) return;
      refunded = true;
      // Pinned to the reserved window: a refund landing after rollover must not dip into the new day.
      await db.execute(sql`
        UPDATE usage_counter
        SET used = used - 1
        WHERE user_id = ${userId}
          AND bucket = ${bucket}::usage_bucket
          AND window_start = ${windowStart.toISOString()}::timestamptz
          AND used > 0
      `);
    },
  };
}

function limitResponse(
  code: LimitCode,
  limit: number,
  resetAt: Date,
  now: Date
): Response {
  const retryAfter = Math.max(
    1,
    Math.ceil((resetAt.getTime() - now.getTime()) / 1000)
  );
  const body: LimitErrorBody = {
    code,
    message:
      code === "RATE_LIMITED"
        ? "Too many requests."
        : "Free plan daily limit reached.",
    limit,
    retryAfter,
    resetAt: resetAt.toISOString(),
  };
  return Response.json(body, {
    status: 429,
    headers: {
      "Retry-After": String(retryAfter),
      "RateLimit-Limit": String(limit),
      "RateLimit-Remaining": "0",
      "RateLimit-Reset": String(retryAfter),
      "Cache-Control": "no-store",
    },
  });
}

// neon-http returns `{ rows }` with timestamptz left as Postgres text and may hand back
// ints as strings; bun-sql returns a bare array with Dates. Raw rows are parsed only here.
type Row = Record<string, unknown>;

function firstRow(result: Row[] | { rows: Row[] }): Row {
  const rows = Array.isArray(result) ? result : result.rows;
  if (!rows[0]) throw new Error("usage query returned no row");
  return rows[0];
}

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value !== "string") throw new Error(`not a timestamp: ${value}`);
  // Postgres text form is "2026-12-03 17:00:00.123+00", which Date only parses as ISO.
  const iso = value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00");
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error(`not a timestamp: ${value}`);
  return date;
}

function toInt(value: unknown): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n)) {
    throw new Error(`not an integer: ${value}`);
  }
  return n;
}

function toBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (value === "t" || value === "true") return true;
  if (value === "f" || value === "false") return false;
  throw new Error(`not a boolean: ${value}`);
}
