import type { DrizzleChat } from "@/lib/db/schema";
import type { ChatPage } from "./list";

type ChatJson = Omit<DrizzleChat, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

export async function fetchChatPage({
  cursor,
  query,
  signal,
}: {
  cursor?: string | null;
  query?: string;
  signal?: AbortSignal;
}): Promise<ChatPage> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  if (query) params.set("q", query);

  const response = await fetch(`/api/chat/list?${params}`, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load threads (${response.status})`);
  }
  const data = (await response.json()) as {
    chats: ChatJson[];
    nextCursor: string | null;
  };
  return {
    chats: data.chats.map((chat) => ({
      ...chat,
      createdAt: new Date(chat.createdAt),
      updatedAt: new Date(chat.updatedAt),
    })),
    nextCursor: data.nextCursor,
  };
}

/** Merges incoming chats into a list, keeping existing (possibly optimistic) entries and newest-first order. */
export function mergeChatLists(
  existing: DrizzleChat[],
  incoming: DrizzleChat[]
): DrizzleChat[] {
  const known = new Set(existing.map((c) => c.id));
  const added = incoming.filter((c) => !known.has(c.id));
  if (added.length === 0) return existing;
  return [...existing, ...added].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
  );
}
