import { auth } from "@/lib/auth";
import { db } from "@/lib/db/db";
import { chats, messages as _messages } from "@/lib/db/schema";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface BranchMessageInput {
  role: "user" | "assistant";
  content: string;
}

interface BranchChatRequest {
  newChatId?: string;
  title?: string;
  messages?: BranchMessageInput[];
}

function isValidMessage(item: unknown): item is BranchMessageInput {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Record<string, unknown>;
  return (
    (candidate.role === "user" || candidate.role === "assistant") &&
    typeof candidate.content === "string"
  );
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  try {
    const body = (await req.json()) as BranchChatRequest;
    const newChatId =
      typeof body.newChatId === "string" ? body.newChatId.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const inputMessages = body.messages;

    if (!newChatId) {
      return NextResponse.json(
        { error: "newChatId is required" },
        { status: 400 }
      );
    }

    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: "title must be between 1 and 200 characters" },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(inputMessages) ||
      inputMessages.length === 0 ||
      !inputMessages.every(isValidMessage)
    ) {
      return NextResponse.json(
        { error: "messages must be a non-empty array of user/assistant messages" },
        { status: 400 }
      );
    }

    const now = new Date();
    const [chat] = await db
      .insert(chats)
      .values({
        id: newChatId,
        title,
        userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const baseTime = now.getTime();
    await db.insert(_messages).values(
      inputMessages.map((msg, index) => ({
        chatId: newChatId,
        content: msg.content,
        role: msg.role,
        userId,
        createdAt: new Date(baseTime + index),
      }))
    );

    return NextResponse.json({ ok: true, chat });
  } catch (error) {
    console.error("Error branching chat:", error);
    return NextResponse.json(
      { error: "Failed to branch chat" },
      { status: 500 }
    );
  }
}
