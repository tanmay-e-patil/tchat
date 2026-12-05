import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { SQL } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sql";

let realDb: ReturnType<typeof drizzle> | null = null;

mock.module("@/lib/db/db", () => ({
  db: new Proxy(
    {},
    {
      get(_, key) {
        if (!realDb) throw new Error("no database configured");
        const value = Reflect.get(realDb, key);
        return typeof value === "function" ? value.bind(realDb) : value;
      },
    }
  ),
}));

const { listChats } = await import("./list");

const dockerAvailable = Bun.spawnSync(["docker", "info"]).exitCode === 0;

describe.skipIf(!dockerAvailable)("listChats against real Postgres", () => {
  let containerId = "";
  let admin: SQL;
  let pool: SQL;

  const docker = (...args: string[]) => {
    const out = Bun.spawnSync(["docker", ...args]);
    if (out.exitCode !== 0) throw new Error(out.stderr.toString());
    return out.stdout.toString().trim();
  };

  beforeAll(
    async () => {
      containerId = docker(
        "run", "--rm", "-d",
        "-p", "127.0.0.1::5432",
        "-e", "POSTGRES_PASSWORD=list",
        "postgres:16",
      );
      const port = docker("port", containerId, "5432").split(":").at(-1);
      const url = `postgres://postgres:list@127.0.0.1:${port}/postgres`;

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
      pool = new SQL({ url, max: 5 });
      realDb = drizzle({ client: pool });

      const migration = readFileSync(
        join(import.meta.dir, "../../../drizzle/0000_shiny_nightmare.sql"),
        "utf8"
      );
      for (const statement of migration.split("--> statement-breakpoint")) {
        if (statement.trim()) await admin.unsafe(statement);
      }
      await admin`
        INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
        VALUES ('a', 'A', 'a@x', false, now(), now()),
               ('b', 'B', 'b@x', false, now(), now())`;
      // 7 chats share one microsecond-precision timestamp (ties broken by id),
      // the rest are spread out; plus noise for another user.
      await admin`
        INSERT INTO chats (user_id, title, updated_at)
        SELECT 'a', 'tied ' || i, '2026-01-01 12:00:00.123456'::timestamp
        FROM generate_series(1, 7) i`;
      await admin`
        INSERT INTO chats (user_id, title, updated_at)
        SELECT 'a', 'chat ' || i, '2026-01-01 12:00:00.123456'::timestamp + (i || ' microseconds')::interval
        FROM generate_series(1, 13) i`;
      await admin`
        INSERT INTO chats (user_id, title) VALUES ('a', '100%_done'), ('b', 'chat other')`;
    },
    60_000
  );

  afterAll(async () => {
    await pool?.close();
    await admin?.close();
    if (containerId) docker("rm", "-f", containerId);
  });

  test("walks every page exactly once in newest-first order", async () => {
    const expected = await admin`
      SELECT id FROM chats WHERE user_id = 'a' ORDER BY updated_at DESC, id DESC`;

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await listChats({ userId: "a", cursor, limit: 3 });
      expect(page.chats.length).toBeLessThanOrEqual(3);
      seen.push(...page.chats.map((c) => c.id));
      cursor = page.nextCursor;
      pages++;
    } while (cursor && pages < 50);

    expect(seen).toEqual(expected.map((r: { id: string }) => r.id));
    expect(pages).toBe(Math.ceil(expected.length / 3));
  });

  test("filters by title case-insensitively, scoped to the user", async () => {
    const page = await listChats({ userId: "a", query: "CHAT 1", limit: 50 });
    expect(page.chats.map((c) => c.title).sort()).toEqual(
      ["chat 1", "chat 10", "chat 11", "chat 12", "chat 13"].sort()
    );
    expect(page.nextCursor).toBeNull();
  });

  test("treats LIKE wildcards in the query literally", async () => {
    const percent = await listChats({ userId: "a", query: "%_" });
    expect(percent.chats.map((c) => c.title)).toEqual(["100%_done"]);
  });
});
