import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { UIMessage } from "ai";
import { and, asc, desc, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/db";
import { chats, messages } from "@/lib/db/schema";
import { toUIMessage } from "@/lib/chat/messages";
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

  const [userChats, chatMessages] = await Promise.all([
    db
      .select()
      .from(chats)
      .where(eq(chats.userId, userId))
      .orderBy(desc(chats.updatedAt)),
    chatId && UUID_RE.test(chatId)
      ? db
          .select({
            id: messages.id,
            role: messages.role,
            content: messages.content,
          })
          .from(messages)
          .where(and(eq(messages.chatId, chatId), eq(messages.userId, userId)))
          .orderBy(asc(messages.createdAt))
      : [],
  ]);

  const initialMessagesByChatId: Record<string, UIMessage[]> =
    chatId && chatMessages.length > 0
      ? { [chatId]: chatMessages.map(toUIMessage) }
      : {};

  return (
    <SidebarProvider>
      <ChatProvider
        userId={userId}
        initialChats={userChats}
        initialNewChatId={crypto.randomUUID()}
        initialMessagesByChatId={initialMessagesByChatId}
      >
        <ChatWorkspace session={session} />
      </ChatProvider>
    </SidebarProvider>
  );
}
