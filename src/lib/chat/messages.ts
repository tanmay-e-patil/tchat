import type { UIMessage } from "ai";

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export function toUIMessage(msg: StoredMessage): UIMessage {
  return {
    id: msg.id,
    role: msg.role,
    parts: [{ type: "text", text: msg.content }],
  };
}
