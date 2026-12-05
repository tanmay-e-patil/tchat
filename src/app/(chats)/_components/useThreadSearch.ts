"use client";

import * as React from "react";
import { useChatContext } from "@/contexts/ChatContext";
import { fetchChatPage } from "@/lib/chat/list-client";

const SEARCH_DEBOUNCE_MS = 250;

interface SearchState {
  query: string;
  cursor: string | null;
  status: "idle" | "loading" | "done" | "error";
}

const IDLE: SearchState = { query: "", cursor: null, status: "idle" };

/**
 * Searches thread titles on the server so matches outside the loaded pages
 * show up. Results are merged into the chat context, so the sidebar keeps
 * filtering `chats` locally and rename/delete keep working on them.
 */
export function useThreadSearch(rawQuery: string) {
  const { mergeChats } = useChatContext();
  const query = rawQuery.trim();
  const [state, setState] = React.useState<SearchState>(IDLE);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const loadingMoreRef = React.useRef(false);

  React.useEffect(() => {
    if (!query) {
      setState(IDLE);
      return;
    }
    setState({ query, cursor: null, status: "loading" });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const page = await fetchChatPage({ query, signal: controller.signal });
        mergeChats(page.chats);
        setState({ query, cursor: page.nextCursor, status: "done" });
      } catch {
        if (!controller.signal.aborted) {
          setState({ query, cursor: null, status: "error" });
        }
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, mergeChats]);

  const loadMore = React.useCallback(async () => {
    if (!state.cursor || state.query !== query || loadingMoreRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const page = await fetchChatPage({ query, cursor: state.cursor });
      mergeChats(page.chats);
      setState((prev) =>
        prev.query === query ? { ...prev, cursor: page.nextCursor } : prev
      );
    } catch {
      // Leave the cursor so scrolling retries.
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [state.cursor, state.query, query, mergeChats]);

  return {
    isSearching: state.status === "loading",
    hasMore: state.query === query && state.cursor !== null,
    isLoadingMore,
    loadMore,
  };
}
