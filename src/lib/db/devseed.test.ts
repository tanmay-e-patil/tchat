import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { verifyPassword } from "better-auth/crypto";
import { Pool } from "pg";
import {
  BASE_SEED_CHATS,
  DEV_USER_EMAIL,
  DEV_USER_ID,
  DEV_USER_PASSWORD,
  OTHER_USER_ID,
  seedDevDatabase,
} from "./devseed";

const dockerAvailable = Bun.spawnSync(["docker", "info"]).exitCode === 0;
const externalUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!dockerAvailable && !externalUrl)(
  "devseed integration",
  () => {
    let containerId = "";
    let dbUrl = "";
    let adminPool: Pool | null = null;
    let tempDbName = "";

    const docker = (...args: string[]) => {
      const out = Bun.spawnSync(["docker", ...args]);
      if (out.exitCode !== 0) throw new Error(out.stderr.toString());
      return out.stdout.toString().trim();
    };

    beforeAll(
      async () => {
        if (externalUrl) {
          const parsed = new URL(externalUrl);
          tempDbName = `tchat_seed_test_${Date.now()}`;
          adminPool = new Pool({ connectionString: externalUrl, max: 2 });
          await adminPool.query(`CREATE DATABASE ${tempDbName}`);
          parsed.pathname = `/${tempDbName}`;
          dbUrl = parsed.toString();
        } else {
          containerId = docker(
            "run",
            "--rm",
            "-d",
            "-p",
            "127.0.0.1::5432",
            "-e",
            "POSTGRES_PASSWORD=seedtest",
            "postgres:16-alpine"
          );
          const port = docker("port", containerId, "5432").split(":").at(-1);
          dbUrl = `postgresql://postgres:seedtest@127.0.0.1:${port}/postgres`;

          for (let attempt = 0; ; attempt++) {
            const probe = new Pool({ connectionString: dbUrl, max: 1 });
            try {
              await probe.query("SELECT 1");
              await probe.end();
              break;
            } catch (error) {
              await probe.end().catch(() => {});
              if (attempt > 60) throw error;
              await Bun.sleep(500);
            }
          }
        }
      },
      { timeout: 120_000 }
    );

    afterAll(async () => {
      if (adminPool && tempDbName) {
        await adminPool
          .query(`DROP DATABASE IF EXISTS ${tempDbName} WITH (FORCE)`)
          .catch(() => {});
        await adminPool.end();
      }
      if (containerId) {
        docker("rm", "-f", containerId);
      }
    });

    test("seeding twice is strictly idempotent and creates verifiable credentials", async () => {
      const fixedNow = new Date("2026-12-05T12:00:00.000Z");
      await seedDevDatabase({ databaseUrl: dbUrl, now: fixedNow });
      await seedDevDatabase({ databaseUrl: dbUrl, now: fixedNow });

      const pool = new Pool({ connectionString: dbUrl, max: 2 });
      try {
        const [{ count: userCount }] = (
          await pool.query('SELECT count(*)::int AS count FROM "user"')
        ).rows;
        const [{ count: chatCount }] = (
          await pool.query("SELECT count(*)::int AS count FROM chats")
        ).rows;
        const [{ count: msgCount }] = (
          await pool.query("SELECT count(*)::int AS count FROM messages")
        ).rows;

        const expectedMessages = BASE_SEED_CHATS.reduce(
          (acc, c) => acc + c.messages.length,
          0
        );
        expect(userCount).toBe(2);
        expect(chatCount).toBe(BASE_SEED_CHATS.length);
        expect(msgCount).toBe(expectedMessages);

        // Verify credential password hash works with Better Auth's verifyPassword
        const [cred] = (
          await pool.query(
            `SELECT u.email, a.password
             FROM "user" u
             JOIN account a ON a.user_id = u.id
             WHERE u.id = $1 AND a.provider_id = 'credential'`,
            [DEV_USER_ID]
          )
        ).rows;
        expect(cred.email).toBe(DEV_USER_EMAIL);
        expect(
          await verifyPassword({
            hash: cred.password,
            password: DEV_USER_PASSWORD,
          })
        ).toBe(true);

        // Verify dev user chats vs other user chats
        const devChats = (
          await pool.query(
            "SELECT id, title FROM chats WHERE user_id = $1 ORDER BY updated_at DESC",
            [DEV_USER_ID]
          )
        ).rows;
        expect(devChats.length).toBe(
          BASE_SEED_CHATS.filter((c) => c.userId === DEV_USER_ID).length
        );
        expect(devChats[0].title).toBe("Streaming markdown & KaTeX architecture");

        const otherChats = (
          await pool.query("SELECT id FROM chats WHERE user_id = $1", [
            OTHER_USER_ID,
          ])
        ).rows;
        expect(otherChats.length).toBe(1);
      } finally {
        await pool.end();
      }
    });

    test("--extra N adds N synthetic threads idempotently", async () => {
      const fixedNow = new Date("2026-12-05T12:00:00.000Z");
      await seedDevDatabase({ databaseUrl: dbUrl, extra: 15, now: fixedNow });
      await seedDevDatabase({ databaseUrl: dbUrl, extra: 15, now: fixedNow });

      const pool = new Pool({ connectionString: dbUrl, max: 2 });
      try {
        const [{ count: chatCount }] = (
          await pool.query("SELECT count(*)::int AS count FROM chats")
        ).rows;
        expect(chatCount).toBe(BASE_SEED_CHATS.length + 15);
      } finally {
        await pool.end();
      }
    });
  }
);
