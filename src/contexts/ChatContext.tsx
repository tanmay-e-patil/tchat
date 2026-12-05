"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import type { UIMessage } from "ai";
import { toast } from "sonner";
import type { DrizzleChat } from "@/lib/db/schema";
import {
  deleteLocalChat,
  loadLocalMessages,
  saveLocalChats,
  saveLocalMessages,
  upsertLocalChat,
  upsertLocalChats,
} from "@/lib/chat/local-store";
import { fetchChatPage, mergeChatLists } from "@/lib/chat/list-client";
import { type StoredMessage, toUIMessage } from "@/lib/chat/messages";

interface ChatContextType {
  userId: string;
  chats: DrizzleChat[];
  hasMoreChats: boolean;
  isLoadingMoreChats: boolean;
  loadMoreChats: () => Promise<void>;
  mergeChats: (chats: DrizzleChat[]) => void;
  activeChatId: string;
  messagesByChatId: Record<string, UIMessage[]>;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  loadMessagesForChat: (
    chatId: string,
    options?: { force?: boolean }
  ) => Promise<void>;
  prefetchChat: (chatId: string) => void;
  selectChat: (chatId: string) => void;
  startNewChat: () => void;
  addChat: (chat: DrizzleChat) => void;
  updateChat: (chatId: string, updates: Partial<DrizzleChat>) => void;
  setChats: (chats: DrizzleChat[]) => void;
  renameChat: (chatId: string, title: string) => Promise<void>;
  deleteChat: (chatId: string) => Promise<void>;
  setMessagesForChat: (chatId: string, messages: UIMessage[]) => void;
  branchChat: (fromChatId: string, upToMessageIndex: number) => void;
}

const ChatContext = createContext<ChatContextType | undefined>(undefined);

function parseChatIdFromPathname(pathname: string | null): string | null {
  if (!pathname) return null;
  const match = pathname.match(/^\/chat\/([^/]+)$/);
  if (!match) return null;
  const id = match[1];
  if (!id || id === "new") return null;
  return id;
}

function uiMessageToText(message: UIMessage): string {
  let text = "";
  for (const part of message.parts) {
    if (part.type === "text" || part.type === "reasoning") {
      text += part.text;
    }
  }
  return text;
}

function formatBranchTitle(sourceTitle: string): string {
  const cleaned = sourceTitle.trim().replace(/^(Branch:\s*)+/i, "");
  const base = cleaned || "Untitled";
  return `Branch: ${base}`.slice(0, 80);
}

export function ChatProvider({
  children,
  userId,
  initialChats,
  initialChatsCursor,
  initialNewChatId,
  initialMessagesByChatId,
}: {
  children: React.ReactNode;
  userId: string;
  initialChats: DrizzleChat[];
  initialChatsCursor: string | null;
  initialNewChatId: string;
  initialMessagesByChatId: Record<string, UIMessage[]>;
}) {
  const pathname = usePathname();

  const [chats, setChatsState] = useState<DrizzleChat[]>(initialChats);
  const [activeChatId, setActiveChatId] = useState<string>(
    () => parseChatIdFromPathname(pathname) ?? initialNewChatId
  );
  const [messagesByChatId, setMessagesByChatId] = useState<
    Record<string, UIMessage[]>
  >(initialMessagesByChatId);
  const [searchQuery, setSearchQuery] = useState("");
  const [chatsCursor, setChatsCursor] = useState<string | null>(
    initialChatsCursor
  );
  const [isLoadingMoreChats, setIsLoadingMoreChats] = useState(false);
  const loadingMoreChatsRef = useRef(false);

  const chatsRef = useRef<DrizzleChat[]>(chats);
  chatsRef.current = chats;

  const activeChatIdRef = useRef<string>(activeChatId);
  activeChatIdRef.current = activeChatId;

  const messagesByChatIdRef = useRef<Record<string, UIMessage[]>>(
    messagesByChatId
  );
  messagesByChatIdRef.current = messagesByChatId;

  const fetchedChatsRef = useRef<Set<string>>(
    new Set(Object.keys(initialMessagesByChatId))
  );
  const inflightFetchesRef = useRef<Set<string>>(new Set());

  // Sync server-seeded chats and messages to IndexedDB on mount
  useEffect(() => {
    // Upsert only: the server sends one page, so absent chats aren't deleted.
    void upsertLocalChats(initialChats);
    for (const [chatId, messages] of Object.entries(initialMessagesByChatId)) {
      void saveLocalMessages(chatId, messages);
    }
  }, [initialChats, initialMessagesByChatId]);

  const loadMessagesForChat = useCallback(
    async (chatId: string, options?: { force?: boolean }) => {
      const force = options?.force ?? false;

      // 1. If not in memory yet, hydrate immediately from IndexedDB
      if (!messagesByChatIdRef.current[chatId]) {
        const localMessages = await loadLocalMessages(chatId);
        if (
          localMessages &&
          localMessages.length > 0 &&
          !messagesByChatIdRef.current[chatId]
        ) {
          setMessagesByChatId((prev) => {
            if (prev[chatId]) return prev;
            return { ...prev, [chatId]: localMessages };
          });
        }
      }

      // 2. Background sync from server (once per session unless forced)
      if (!force && fetchedChatsRef.current.has(chatId)) {
        return;
      }
      if (inflightFetchesRef.current.has(chatId)) {
        return;
      }

      inflightFetchesRef.current.add(chatId);
      try {
        const response = await fetch(
          `/api/chat?chatId=${encodeURIComponent(chatId)}`
        );
        if (!response.ok) {
          if (response.status === 404) {
            fetchedChatsRef.current.add(chatId);
          }
          return;
        }
        const data = (await response.json()) as { messages?: StoredMessage[] };
        const serverMessages = Array.isArray(data.messages)
          ? data.messages.map(toUIMessage)
          : [];
        fetchedChatsRef.current.add(chatId);

        setMessagesByChatId((prev) => ({
          ...prev,
          [chatId]: serverMessages,
        }));
        void saveLocalMessages(chatId, serverMessages);
      } catch {
        // Silent background failure: keep stale memory/IndexedDB state
      } finally {
        inflightFetchesRef.current.delete(chatId);
      }
    },
    []
  );

  // Load messages for the initially active chat on mount if it came from /chat/<id>
  useEffect(() => {
    const initialId = parseChatIdFromPathname(pathname);
    if (initialId) {
      void loadMessagesForChat(initialId);
    }
    // Only run on initial mount; subsequent switches go through selectChat / popstate
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep activeChatId in sync with browser Back/Forward
  useEffect(() => {
    const handlePopState = () => {
      const pathChatId = parseChatIdFromPathname(window.location.pathname);
      if (pathChatId) {
        setActiveChatId(pathChatId);
        void loadMessagesForChat(pathChatId);
      } else {
        setActiveChatId(crypto.randomUUID());
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [loadMessagesForChat]);

  const prefetchChat = useCallback(
    (chatId: string) => {
      void loadMessagesForChat(chatId);
    },
    [loadMessagesForChat]
  );

  const selectChat = useCallback(
    (chatId: string) => {
      setActiveChatId(chatId);
      const targetPath = `/chat/${chatId}`;
      if (
        typeof window !== "undefined" &&
        window.location.pathname !== targetPath
      ) {
        window.history.pushState(null, "", targetPath);
      }
      void loadMessagesForChat(chatId);
    },
    [loadMessagesForChat]
  );

  const startNewChat = useCallback(() => {
    const newId = crypto.randomUUID();
    setActiveChatId(newId);
    if (
      typeof window !== "undefined" &&
      window.location.pathname !== "/chat/new"
    ) {
      window.history.pushState(null, "", "/chat/new");
    }
  }, []);

  const addChat = useCallback((chat: DrizzleChat) => {
    setChatsState((prev) => {
      if (prev.some((c) => c.id === chat.id)) return prev;
      return [chat, ...prev];
    });
    fetchedChatsRef.current.add(chat.id);
    void upsertLocalChat(chat);
  }, []);

  const updateChat = useCallback(
    (chatId: string, updates: Partial<DrizzleChat>) => {
      const existing = chatsRef.current.find((c) => c.id === chatId);
      setChatsState((prev) =>
        prev.map((chat) =>
          chat.id === chatId ? { ...chat, ...updates } : chat
        )
      );
      if (existing) {
        void upsertLocalChat({ ...existing, ...updates });
      }
    },
    []
  );

  const mergeChats = useCallback((incoming: DrizzleChat[]) => {
    if (incoming.length === 0) return;
    setChatsState((prev) => mergeChatLists(prev, incoming));
    void upsertLocalChats(incoming);
  }, []);

  const loadMoreChats = useCallback(async () => {
    if (!chatsCursor || loadingMoreChatsRef.current) return;
    loadingMoreChatsRef.current = true;
    setIsLoadingMoreChats(true);
    try {
      const page = await fetchChatPage({ cursor: chatsCursor });
      mergeChats(page.chats);
      setChatsCursor(page.nextCursor);
    } catch {
      toast.error("Failed to load more threads");
    } finally {
      loadingMoreChatsRef.current = false;
      setIsLoadingMoreChats(false);
    }
  }, [chatsCursor, mergeChats]);

  const setChats = useCallback((newChats: DrizzleChat[]) => {
    setChatsState(newChats);
    void saveLocalChats(newChats);
  }, []);

  const renameChat = useCallback(async (chatId: string, rawTitle: string) => {
    const title = rawTitle.trim();
    if (!title) return;

    const previousChat = chatsRef.current.find((c) => c.id === chatId);
    if (!previousChat || previousChat.title === title) return;

    const optimisticChat: DrizzleChat = {
      ...previousChat,
      title,
      updatedAt: new Date(),
    };

    setChatsState((prev) =>
      prev.map((c) => (c.id === chatId ? optimisticChat : c))
    );
    void upsertLocalChat(optimisticChat);

    try {
      const response = await fetch("/api/chat", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, title }),
      });

      if (!response.ok) {
        throw new Error("Failed to rename thread");
      }
    } catch {
      setChatsState((prev) =>
        prev.map((c) => (c.id === chatId ? previousChat : c))
      );
      void upsertLocalChat(previousChat);
      toast.error("Failed to rename thread");
    }
  }, []);

  const deleteChat = useCallback(
    async (chatId: string) => {
      const previousChats = chatsRef.current;
      const previousChat = previousChats.find((c) => c.id === chatId);
      const previousMessages = messagesByChatIdRef.current[chatId];

      setChatsState((prev) => prev.filter((c) => c.id !== chatId));
      setMessagesByChatId((prev) => {
        if (!(chatId in prev)) return prev;
        const next = { ...prev };
        delete next[chatId];
        return next;
      });
      fetchedChatsRef.current.delete(chatId);
      void deleteLocalChat(chatId);

      if (activeChatIdRef.current === chatId) {
        startNewChat();
      }

      try {
        const response = await fetch("/api/chat", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chatId }),
        });

        if (!response.ok) {
          throw new Error("Failed to delete thread");
        }
      } catch {
        setChatsState(previousChats);
        if (previousChat) {
          void upsertLocalChat(previousChat);
        }
        if (previousMessages) {
          setMessagesByChatId((prev) => ({
            ...prev,
            [chatId]: previousMessages,
          }));
          void saveLocalMessages(chatId, previousMessages);
        }
        toast.error("Failed to delete thread");
      }
    },
    [startNewChat]
  );

  const setMessagesForChat = useCallback(
    (chatId: string, messages: UIMessage[]) => {
      setMessagesByChatId((prev) => {
        if (prev[chatId] === messages) return prev;
        return { ...prev, [chatId]: messages };
      });
      void saveLocalMessages(chatId, messages);
    },
    []
  );

  const branchChat = useCallback(
    (fromChatId: string, upToMessageIndex: number) => {
      const sourceMessages = messagesByChatIdRef.current[fromChatId] ?? [];
      const sliced = sourceMessages.slice(0, upToMessageIndex + 1);
      if (sliced.length === 0) return;

      const sourceChat = chatsRef.current.find((c) => c.id === fromChatId);
      const title = formatBranchTitle(sourceChat?.title ?? "Untitled");
      const newChatId = crypto.randomUUID();
      const now = new Date();

      const newChat: DrizzleChat = {
        id: newChatId,
        title,
        userId,
        createdAt: now,
        updatedAt: now,
      };

      const branchedMessages: UIMessage[] = sliced.map((msg) => ({
        ...msg,
        id: crypto.randomUUID(),
      }));

      setChatsState((prev) => [newChat, ...prev]);
      setMessagesByChatId((prev) => ({
        ...prev,
        [newChatId]: branchedMessages,
      }));
      fetchedChatsRef.current.add(newChatId);
      void upsertLocalChat(newChat);
      void saveLocalMessages(newChatId, branchedMessages);

      setActiveChatId(newChatId);
      if (typeof window !== "undefined") {
        window.history.pushState(null, "", `/chat/${newChatId}`);
      }

      const payloadMessages = branchedMessages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: uiMessageToText(m),
        }));

      void fetch("/api/chat/branch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newChatId,
          title,
          messages: payloadMessages,
        }),
      })
        .then((res) => {
          if (!res.ok) {
            toast.error("Failed to save branched conversation");
          }
        })
        .catch(() => {
          toast.error("Failed to save branched conversation");
        });
    },
    [userId]
  );

  const value = useMemo<ChatContextType>(
    () => ({
      userId,
      chats,
      hasMoreChats: chatsCursor !== null,
      isLoadingMoreChats,
      loadMoreChats,
      mergeChats,
      activeChatId,
      messagesByChatId,
      searchQuery,
      setSearchQuery,
      loadMessagesForChat,
      prefetchChat,
      selectChat,
      startNewChat,
      addChat,
      updateChat,
      setChats,
      renameChat,
      deleteChat,
      setMessagesForChat,
      branchChat,
    }),
    [
      userId,
      chats,
      chatsCursor,
      isLoadingMoreChats,
      loadMoreChats,
      mergeChats,
      activeChatId,
      messagesByChatId,
      searchQuery,
      loadMessagesForChat,
      prefetchChat,
      selectChat,
      startNewChat,
      addChat,
      updateChat,
      setChats,
      renameChat,
      deleteChat,
      setMessagesForChat,
      branchChat,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChatContext() {
  const context = useContext(ChatContext);
  if (context === undefined) {
    throw new Error("useChatContext must be used within a ChatProvider");
  }
  return context;
}
