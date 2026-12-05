import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { UIMessage } from "ai";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/db";
import { chats, messages } from "@/lib/db/schema";
import { toUIMessage } from "@/lib/chat/messages";
import { listChats } from "@/lib/chat/list";
import { SidebarProvider } from "@/components/ui/sidebar";
import { ChatProvider } from "@/contexts/ChatContext";
import { ChatWorkspace } from "./ChatWorkspace";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function ChatShell({ chatId }: { chatId?: string }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/login");
  }
  const userId = session.user.id;

  const validChatId = chatId && UUID_RE.test(chatId) ? chatId : null;

  const [firstPage, activeChatRows, chatMessages] = await Promise.all([
    listChats({ userId }),
    validChatId
      ? db
          .select()
          .from(chats)
          .where(and(eq(chats.id, validChatId), eq(chats.userId, userId)))
      : [],
    validChatId
      ? db
          .select({
            id: messages.id,
            role: messages.role,
            content: messages.content,
          })
          .from(messages)
          .where(
            and(eq(messages.chatId, validChatId), eq(messages.userId, userId))
          )
          .orderBy(asc(messages.createdAt))
      : [],
  ]);

  // An old thread opened by URL may sit beyond the first page; include it so
  // the header title and sidebar highlight still work.
  const userChats = [...firstPage.chats];
  const activeChat = activeChatRows[0];
  if (activeChat && !userChats.some((c) => c.id === activeChat.id)) {
    userChats.push(activeChat);
  }

  const initialMessagesByChatId: Record<string, UIMessage[]> =
    chatId && chatMessages.length > 0
      ? { [chatId]: chatMessages.map(toUIMessage) }
      : {};

  return (
    <SidebarProvider>
      <ChatProvider
        userId={userId}
        initialChats={userChats}
        initialChatsCursor={firstPage.nextCursor}
        initialNewChatId={crypto.randomUUID()}
        initialMessagesByChatId={initialMessagesByChatId}
      >
        <ChatWorkspace session={session} />
      </ChatProvider>
    </SidebarProvider>
  );
}
