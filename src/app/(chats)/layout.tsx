import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/db";
import { chats } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import { SidebarProvider } from "@/components/ui/sidebar";
import { ChatProvider } from "@/contexts/ChatContext";
import { ChatWorkspace } from "./_components/ChatWorkspace";

export default async function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/auth/login");
  }

  const userChats = await db
    .select()
    .from(chats)
    .where(eq(chats.userId, session.user.id))
    .orderBy(desc(chats.updatedAt))
    .execute();

  const initialNewChatId = crypto.randomUUID();

  return (
    <SidebarProvider>
      <ChatProvider
        userId={session.user.id}
        initialChats={userChats}
        initialNewChatId={initialNewChatId}
      >
        <ChatWorkspace session={session} />
        <div className="hidden" aria-hidden="true">
          {children}
        </div>
      </ChatProvider>
    </SidebarProvider>
  );
}
