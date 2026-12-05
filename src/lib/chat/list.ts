import { and, desc, eq, ilike, sql } from "drizzle-orm";
import { db } from "@/lib/db/db";
import { chats, type DrizzleChat } from "@/lib/db/schema";
import { recordChatListQuery } from "@/lib/observability/metrics";

export const CHAT_PAGE_SIZE = 50;

export interface ChatPage {
  chats: DrizzleChat[];
  nextCursor: string | null;
}

// Cursor is "<updated_at as postgres text>|<id>". Using the database's own text
// form keeps microsecond precision, which a JS Date would truncate.
function parseCursor(cursor: string): { updatedAt: string; id: string } | null {
  const sep = cursor.lastIndexOf("|");
  if (sep <= 0) return null;
  return { updatedAt: cursor.slice(0, sep), id: cursor.slice(sep + 1) };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listChats({
  userId,
  cursor,
  query,
  limit = CHAT_PAGE_SIZE,
}: {
  userId: string;
  cursor?: string | null;
  query?: string | null;
  limit?: number;
}): Promise<ChatPage> {
  const after = cursor ? parseCursor(cursor) : null;
  const q = query?.trim();
  const startedAt = performance.now();

  let rows;
  try {
    rows = await db
      .select({
        id: chats.id,
        title: chats.title,
        createdAt: chats.createdAt,
        updatedAt: chats.updatedAt,
        userId: chats.userId,
        cursorTs: sql<string>`${chats.updatedAt}::text`,
      })
      .from(chats)
      .where(
        and(
          eq(chats.userId, userId),
          q ? ilike(chats.title, `%${escapeLike(q)}%`) : undefined,
          after
            ? sql`(${chats.updatedAt}, ${chats.id}) < (${after.updatedAt}::timestamp, ${after.id}::uuid)`
            : undefined
        )
      )
      .orderBy(desc(chats.updatedAt), desc(chats.id))
      .limit(limit + 1);
    recordChatListQuery(true, performance.now() - startedAt);
  } catch (error) {
    recordChatListQuery(false, performance.now() - startedAt);
    throw error;
  }

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    chats: page.map(({ id, title, createdAt, updatedAt, userId }) => ({
      id,
      title,
      createdAt,
      updatedAt,
      userId,
    })),
    nextCursor:
      rows.length > limit && last ? `${last.cursorTs}|${last.id}` : null,
  };
}
