import type { DrizzleChat } from "@/lib/db/schema";

export interface ThreadGroup {
  label: string;
  chats: DrizzleChat[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function groupLabel(date: Date, now: Date, startOfToday: number): string {
  const t = date.getTime();
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - DAY_MS) return "Yesterday";
  if (t >= startOfToday - 7 * DAY_MS) return "Previous 7 days";
  if (t >= startOfToday - 30 * DAY_MS) return "Previous 30 days";
  const month = date.toLocaleString("en-US", { month: "long" });
  return date.getFullYear() === now.getFullYear()
    ? month
    : `${month} ${date.getFullYear()}`;
}

/** Buckets newest-first chats into date sections, preserving order. */
export function groupThreadsByDate(
  chats: DrizzleChat[],
  now: Date
): ThreadGroup[] {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const groups: ThreadGroup[] = [];
  const byLabel = new Map<string, ThreadGroup>();
  for (const chat of chats) {
    const label = groupLabel(chat.updatedAt, now, startOfToday);
    let group = byLabel.get(label);
    if (!group) {
      group = { label, chats: [] };
      byLabel.set(label, group);
      groups.push(group);
    }
    group.chats.push(chat);
  }
  return groups;
}
