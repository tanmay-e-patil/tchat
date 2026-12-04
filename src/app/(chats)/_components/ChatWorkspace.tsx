"use client";

import { useEffect } from "react";
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { ModeToggle } from "@/components/theme-toggle";
import type { Session } from "@/lib/auth";
import { useChatContext } from "@/contexts/ChatContext";
import { AppSidebar } from "./AppSidebar";
import ChatComponent from "./ChatComponent";

interface ChatWorkspaceProps {
  session: Session;
}

export function ChatWorkspace({ session }: ChatWorkspaceProps) {
  const { chats, activeChatId, startNewChat } = useChatContext();
  const activeChat = chats.find((c) => c.id === activeChatId);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (!e.shiftKey && !e.altKey && key === "k") {
        e.preventDefault();
        const searchInput = document.getElementById(
          "sidebar-thread-search"
        ) as HTMLInputElement | null;
        searchInput?.focus();
        searchInput?.select();
      } else if (e.shiftKey && !e.altKey && key === "o") {
        e.preventDefault();
        startNewChat();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [startNewChat]);

  return (
    <div className="flex w-full h-screen">
      <AppSidebar session={session} />
      <SidebarInset className="min-w-0 overflow-hidden md:border">
        <div className="flex items-center gap-2 p-2">
          <SidebarTrigger />
          <span className="flex-1 truncate text-sm font-medium text-muted-foreground">
            {activeChat?.title ?? "New Chat"}
          </span>
          <ModeToggle />
        </div>
        <div className="flex-1 overflow-hidden">
          <ChatComponent
            key={activeChatId}
            userId={session.user.id}
            chatId={activeChatId}
          />
        </div>
      </SidebarInset>
    </div>
  );
}
