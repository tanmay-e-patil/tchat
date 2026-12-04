"use client";

import { Search, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarInput,
} from "@/components/ui/sidebar";
import { useChatContext } from "@/contexts/ChatContext";

export function SearchForm({ ...props }: React.ComponentProps<"form">) {
  const { searchQuery, setSearchQuery } = useChatContext();

  return (
    <form onSubmit={(e) => e.preventDefault()} {...props}>
      <SidebarGroup className="py-0 px-0">
        <SidebarGroupContent className="relative">
          <Label htmlFor="sidebar-thread-search" className="sr-only">
            Search threads
          </Label>
          <SidebarInput
            id="sidebar-thread-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search threads... (⌘K)"
            className="h-10 pl-9 pr-8"
          />
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 opacity-50 select-none" />
          {searchQuery.length > 0 && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </SidebarGroupContent>
      </SidebarGroup>
    </form>
  );
}
