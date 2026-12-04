"use client";

import * as React from "react";
import { MoreHorizontal, Pencil, Sparkles, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";

import { NavUser } from "./NavUser";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { SearchForm } from "./SearchForm";
import { LoginButton } from "@/app/(chats)/_components/LoginButton";
import type { Session } from "@/lib/auth";
import { useChatContext } from "@/contexts/ChatContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { limitMessage, parseLimitError } from "@/lib/usage/contract";

interface AppSidebarProps {
  session: Session | null;
}

export function AppSidebar({
  session,
  ...props
}: AppSidebarProps & React.ComponentProps<typeof Sidebar>) {
  const {
    chats,
    activeChatId,
    searchQuery,
    selectChat,
    startNewChat,
    prefetchChat,
    updateChat,
    renameChat,
    deleteChat,
  } = useChatContext();
  const [isUpdating, setIsUpdating] = React.useState<string | null>(null);
  const [editingChatId, setEditingChatId] = React.useState<string | null>(null);
  const [draftTitle, setDraftTitle] = React.useState("");
  const cancelRenameRef = React.useRef(false);
  const { isMobile, setOpenMobile } = useSidebar();

  const userData = {
    email: session?.user.email ?? "",
    name: session?.user.name ?? "",
    avatar: session?.user.image ?? "",
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredChats = React.useMemo(() => {
    if (!normalizedQuery) return chats;
    return chats.filter((chat) =>
      chat.title.toLowerCase().includes(normalizedQuery)
    );
  }, [chats, normalizedQuery]);

  const handleMobileSidebarClose = React.useCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [isMobile, setOpenMobile]);

  async function handleRegenerateTitle(chatId: string): Promise<void> {
    setIsUpdating(chatId);

    try {
      const response = await fetch("/api/chat/title", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ chatId }),
      });

      if (response.ok) {
        const data = (await response.json()) as { title?: string };
        if (data.title) {
          updateChat(chatId, { title: data.title });
        }
      } else if (response.status === 429) {
        const limit = parseLimitError(await response.text());
        toast.error(limit ? limitMessage(limit) : "Too many requests.");
      } else {
        toast.error("Failed to update title");
      }
    } catch {
      toast.error("Failed to update title");
    } finally {
      setIsUpdating(null);
    }
  }

  function startRename(chatId: string, currentTitle: string) {
    cancelRenameRef.current = false;
    setEditingChatId(chatId);
    setDraftTitle(currentTitle);
  }

  function commitRename(chatId: string) {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false;
      setEditingChatId(null);
      return;
    }
    const trimmed = draftTitle.trim();
    setEditingChatId(null);
    if (trimmed) {
      void renameChat(chatId, trimmed);
    }
  }

  function handleDeleteThread(chatId: string) {
    void deleteChat(chatId);
    toast("Deleted thread");
  }

  return (
    <TooltipProvider>
      <Sidebar variant="inset" {...props}>
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <Link
                  href="/chat/new"
                  prefetch={false}
                  onMouseDown={(e) => {
                    if (
                      e.button === 0 &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.altKey &&
                      !e.shiftKey
                    ) {
                      e.preventDefault();
                      startNewChat();
                      handleMobileSidebarClose();
                    }
                  }}
                  onClick={(e) => {
                    if (
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                    }
                  }}
                >
                  <Image
                    src="/favicon.svg"
                    alt=""
                    width={32}
                    height={32}
                    className="size-8 rounded-lg"
                  />
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">TChat</span>
                    <span className="truncate text-xs">Free Plan</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarMenu className="gap-0">
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                size="lg"
                variant="outline"
                className="flex items-center justify-center text-center border mb-2 bg-primary text-primary-foreground shadow-sm hover:bg-primary/85 hover:text-primary-foreground active:bg-primary/85 active:text-primary-foreground"
              >
                <Link
                  href="/chat/new"
                  prefetch={false}
                  onMouseDown={(e) => {
                    if (
                      e.button === 0 &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.altKey &&
                      !e.shiftKey
                    ) {
                      e.preventDefault();
                      startNewChat();
                      handleMobileSidebarClose();
                    }
                  }}
                  onClick={(e) => {
                    if (
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                    }
                  }}
                >
                  <span>New Chat</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SearchForm className="mb-4" />
            {filteredChats.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                {normalizedQuery
                  ? `No threads matching "${searchQuery.trim()}"`
                  : "No threads yet"}
              </div>
            ) : (
              filteredChats.map((item) => {
                const isEditing = editingChatId === item.id;
                return (
                  <SidebarMenuItem
                    key={item.id}
                    className="mb-1"
                    onMouseEnter={() => prefetchChat(item.id)}
                  >
                    {isEditing ? (
                      <div className="flex items-center px-1 py-1">
                        <input
                          type="text"
                          value={draftTitle}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={() => commitRename(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelRenameRef.current = true;
                              setEditingChatId(null);
                            }
                          }}
                          aria-label="Rename thread"
                          className="h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        />
                      </div>
                    ) : (
                      <SidebarMenuButton
                        asChild
                        isActive={item.id === activeChatId}
                        className="h-10 px-3"
                      >
                        <a
                          href={`/chat/${item.id}`}
                          onMouseDown={(e) => {
                            if (
                              e.button === 0 &&
                              !e.metaKey &&
                              !e.ctrlKey &&
                              !e.altKey
                            ) {
                              e.preventDefault();
                              if (e.shiftKey) {
                                handleDeleteThread(item.id);
                              } else {
                                selectChat(item.id);
                                handleMobileSidebarClose();
                              }
                            }
                          }}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.altKey) {
                              e.preventDefault();
                              if (e.detail === 0) {
                                selectChat(item.id);
                                handleMobileSidebarClose();
                              }
                            }
                          }}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            startRename(item.id, item.title);
                          }}
                        >
                          {isUpdating === item.id ? (
                            <Skeleton className="h-4 w-full" />
                          ) : (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="truncate">{item.title}</span>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{item.title}</p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </a>
                      </SidebarMenuButton>
                    )}
                    {!isEditing && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <SidebarMenuAction
                            showOnHover
                            className="right-1.5 top-1/2! -translate-y-1/2"
                          >
                            <MoreHorizontal />
                          </SidebarMenuAction>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="right" align="start">
                          <DropdownMenuItem
                            onClick={() => startRename(item.id, item.title)}
                          >
                            <Pencil />
                            <span>Rename</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleRegenerateTitle(item.id)}
                            disabled={isUpdating === item.id}
                          >
                            <Sparkles />
                            <span>
                              {isUpdating === item.id
                                ? "Updating..."
                                : "Update Title"}
                            </span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDeleteThread(item.id)}
                          >
                            <Trash2 />
                            <span>Delete Thread</span>
                            <span className="ml-auto pl-3 text-[11px] text-muted-foreground">
                              ⇧Click
                            </span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </SidebarMenuItem>
                );
              })
            )}
          </SidebarMenu>
        </SidebarContent>
        <SidebarFooter>
          {session ? <NavUser user={userData} /> : <LoginButton className="w-full" />}
        </SidebarFooter>
      </Sidebar>
    </TooltipProvider>
  );
}
