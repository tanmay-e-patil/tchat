import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { account, chats, messages, user } from "./schema";

export const DEFAULT_DEV_DATABASE_URL =
  "postgresql://tchat:tchat@127.0.0.1:54332/tchat";

export const DEV_USER_ID = "dev-user-tchat";
export const DEV_USER_EMAIL = "dev@tchat.local";
export const DEV_USER_PASSWORD = "dev-password-1234";
export const DEV_USER_NAME = "TChat Dev";

export const OTHER_USER_ID = "other-user-tchat";
export const OTHER_USER_EMAIL = "other@tchat.local";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(__dirname, "../../../drizzle");

export interface SeedChatFixture {
  id: string;
  userId: string;
  title: string;
  ageHours: number;
  messages: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
  }>;
}

function deterministicUuid(group: number, index: number): string {
  const g = group.toString(16).padStart(4, "0");
  const n = index.toString(16).padStart(12, "0");
  return `11111111-2222-4333-${g}-${n}`;
}

export const BASE_SEED_CHATS: SeedChatFixture[] = [
  {
    id: deterministicUuid(1, 1),
    userId: DEV_USER_ID,
    title: "Streaming markdown & KaTeX architecture",
    ageHours: 0.5,
    messages: [
      {
        id: deterministicUuid(10, 1),
        role: "user",
        content:
          "Show me how TChat splits streaming markdown and renders math blocks.",
      },
      {
        id: deterministicUuid(10, 2),
        role: "assistant",
        content: [
          "TChat splits incoming markdown into stable blocks so completed paragraphs and code fences do not re-parse on every token.",
          "",
          "```ts",
          "export function greet(name: string): string {",
          "  return `Hello, ${name}!`;",
          "}",
          "```",
          "",
          "Inline math like $a^2 + b^2 = c^2$ and display math both render with KaTeX:",
          "",
          "$$",
          "E = mc^2",
          "$$",
        ].join("\n"),
      },
    ],
  },
  {
    id: deterministicUuid(1, 2),
    userId: DEV_USER_ID,
    title: "Empty thread edge state",
    ageHours: 2,
    messages: [],
  },
  {
    id: deterministicUuid(1, 3),
    userId: DEV_USER_ID,
    title: "Postgres cursor pagination deep dive",
    ageHours: 28,
    messages: Array.from({ length: 12 }, (_, idx) => ({
      id: deterministicUuid(11, idx + 1),
      role: (idx % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content:
        idx % 2 === 0
          ? `Turn ${Math.floor(idx / 2) + 1}: How does keyset pagination handle timestamp ties?`
          : `Turn ${Math.floor(idx / 2) + 1}: Ordering by \`(updated_at DESC, id DESC)\` with a tuple comparison \`(updated_at, id) < ($1, $2)\` ensures deterministic paging even when timestamps collide.`,
    })),
  },
  {
    id: deterministicUuid(1, 4),
    userId: DEV_USER_ID,
    title: "100%_coverage & wildcard search check",
    ageHours: 72,
    messages: [
      {
        id: deterministicUuid(12, 1),
        role: "user",
        content: "Does thread search escape SQL LIKE wildcards like % and _?",
      },
      {
        id: deterministicUuid(12, 2),
        role: "assistant",
        content:
          "Yes — `escapeLike()` escapes backslashes, `%`, and `_` before passing the pattern to `ILIKE`.",
      },
    ],
  },
  {
    id: deterministicUuid(1, 5),
    userId: DEV_USER_ID,
    title:
      "Very long thread title designed to verify sidebar ellipsis truncation and hover tooltip overflow behavior cleanly",
    ageHours: 24 * 12,
    messages: [
      {
        id: deterministicUuid(13, 1),
        role: "user",
        content: "Check sidebar truncation on narrow viewports.",
      },
      {
        id: deterministicUuid(13, 2),
        role: "assistant",
        content: "The title truncates cleanly with CSS `truncate` and shows full text on hover.",
      },
    ],
  },
  {
    id: deterministicUuid(1, 6),
    userId: DEV_USER_ID,
    title: "Historical archive thread",
    ageHours: 24 * 45,
    messages: [
      {
        id: deterministicUuid(14, 1),
        role: "user",
        content: "Older thread for monthly date grouping.",
      },
      {
        id: deterministicUuid(14, 2),
        role: "assistant",
        content: "Grouped under its calendar month in the sidebar.",
      },
    ],
  },
  {
    id: deterministicUuid(1, 7),
    userId: OTHER_USER_ID,
    title: "Private thread for another user",
    ageHours: 1,
    messages: [
      {
        id: deterministicUuid(15, 1),
        role: "user",
        content: "Must never appear in the dev user's thread list.",
      },
    ],
  },
];

export interface SeedOptions {
  databaseUrl?: string;
  extra?: number;
  now?: Date;
}

export interface SeedResult {
  users: number;
  chats: number;
  messages: number;
  devEmail: string;
  devPassword: string;
}

export async function seedDevDatabase(
  options: SeedOptions = {}
): Promise<SeedResult> {
  const databaseUrl =
    options.databaseUrl ??
    process.env.DATABASE_URL ??
    DEFAULT_DEV_DATABASE_URL;
  const extra = Math.max(0, Math.floor(options.extra ?? 0));
  const now = options.now ?? new Date();

  const pool = new Pool({ connectionString: databaseUrl, max: 5 });
  const db = drizzle(pool);

  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const passwordHash = await hashPassword(DEV_USER_PASSWORD);

    await db
      .insert(user)
      .values([
        {
          id: DEV_USER_ID,
          name: DEV_USER_NAME,
          email: DEV_USER_EMAIL,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: OTHER_USER_ID,
          name: "Other User",
          email: OTHER_USER_EMAIL,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      ])
      .onConflictDoUpdate({
        target: user.id,
        set: {
          name: sql`excluded.name`,
          emailVerified: true,
          updatedAt: now,
        },
      });

    // Ensure OTHER_USER_ID keeps its own name after conflict update
    await db
      .insert(account)
      .values({
        id: `cred-${DEV_USER_ID}`,
        accountId: DEV_USER_ID,
        providerId: "credential",
        userId: DEV_USER_ID,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: account.id,
        set: {
          password: passwordHash,
          updatedAt: now,
        },
      });

    let chatCount = 0;
    let messageCount = 0;

    for (const fixture of BASE_SEED_CHATS) {
      const updatedAt = new Date(
        now.getTime() - fixture.ageHours * 60 * 60 * 1000
      );
      const createdAt = new Date(updatedAt.getTime() - 60_000);

      await db
        .insert(chats)
        .values({
          id: fixture.id,
          userId: fixture.userId,
          title: fixture.title,
          createdAt,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: chats.id,
          set: {
            title: fixture.title,
            updatedAt,
          },
        });
      chatCount += 1;

      for (let i = 0; i < fixture.messages.length; i++) {
        const msg = fixture.messages[i];
        const msgCreatedAt = new Date(createdAt.getTime() + (i + 1) * 1_000);
        await db
          .insert(messages)
          .values({
            id: msg.id,
            chatId: fixture.id,
            userId: fixture.userId,
            role: msg.role,
            content: msg.content,
            createdAt: msgCreatedAt,
          })
          .onConflictDoUpdate({
            target: messages.id,
            set: {
              content: msg.content,
              role: msg.role,
            },
          });
        messageCount += 1;
      }
    }

    if (extra > 0) {
      const extraChatRows = [];
      const extraMsgRows = [];
      for (let i = 1; i <= extra; i++) {
        const chatId = deterministicUuid(9000, i);
        const updatedAt = new Date(now.getTime() - (i + 100) * 60_000);
        extraChatRows.push({
          id: chatId,
          userId: DEV_USER_ID,
          title: `Synthetic perf thread #${String(i).padStart(4, "0")}`,
          createdAt: new Date(updatedAt.getTime() - 30_000),
          updatedAt,
        });
        extraMsgRows.push({
          id: deterministicUuid(9001, i),
          chatId,
          userId: DEV_USER_ID,
          role: "user" as const,
          content: `Benchmark prompt ${i}`,
          createdAt: updatedAt,
        });
      }

      const BATCH = 200;
      for (let i = 0; i < extraChatRows.length; i += BATCH) {
        await db
          .insert(chats)
          .values(extraChatRows.slice(i, i + BATCH))
          .onConflictDoNothing({ target: chats.id });
      }
      for (let i = 0; i < extraMsgRows.length; i += BATCH) {
        await db
          .insert(messages)
          .values(extraMsgRows.slice(i, i + BATCH))
          .onConflictDoNothing({ target: messages.id });
      }
      chatCount += extraChatRows.length;
      messageCount += extraMsgRows.length;
    }

    return {
      users: 2,
      chats: chatCount,
      messages: messageCount,
      devEmail: DEV_USER_EMAIL,
      devPassword: DEV_USER_PASSWORD,
    };
  } finally {
    await pool.end();
  }
}
