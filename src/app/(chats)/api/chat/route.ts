import { auth } from "@/lib/auth";
import { db } from "@/lib/db/db";
import { getChatModel } from "@/lib/ai/model";
import { recordChatRequest } from "@/lib/observability/metrics";
import {
  streamText,
  UIMessage,
  convertToModelMessages,
  smoothStream,
} from "ai";
import { chats, messages as _messages } from "@/lib/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { reserve } from "@/lib/usage/quota";
import { NextResponse } from "next/server";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

// Cache configuration
export const dynamic = "force-dynamic";
export const revalidate = 0;

function uiMessageToString(message: UIMessage): string {
  let fullText = "";
  for (const part of message.parts) {
    if (part.type === "text" || part.type === "reasoning") {
      fullText += part.text;
    }
    // You might also handle other part types if you want to include their data in the string
    // For example, if you have custom data parts, you could stringify them
  }
  return fullText;
}

interface AIChatRequestProps {
  messages: UIMessage[];
  chatId: string;
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const chatId = new URL(req.url).searchParams.get("chatId");
  if (!chatId) {
    return NextResponse.json(
      { error: "chatId is required" },
      { status: 400 }
    );
  }

  const found = await db
    .select({ id: chats.id })
    .from(chats)
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
    .execute();

  if (found.length !== 1) {
    return NextResponse.json({ error: "Chat not found" }, { status: 404 });
  }

  const chatMessages = await db
    .select()
    .from(_messages)
    .where(eq(_messages.chatId, chatId))
    .orderBy(asc(_messages.createdAt))
    .execute();

  return NextResponse.json({ messages: chatMessages });
}

export async function PATCH(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  try {
    const body = (await req.json()) as { chatId?: string; title?: string };
    const chatId = typeof body.chatId === "string" ? body.chatId : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";

    if (!chatId) {
      return NextResponse.json(
        { error: "chatId is required" },
        { status: 400 }
      );
    }

    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: "title must be between 1 and 200 characters" },
        { status: 400 }
      );
    }

    const updated = await db
      .update(chats)
      .set({
        title,
        updatedAt: new Date(),
      })
      .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
      .returning({ id: chats.id });

    if (updated.length === 0) {
      return NextResponse.json({ error: "Chat not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, title });
  } catch (error) {
    console.error("Error updating chat title:", error);
    return NextResponse.json(
      { error: "Failed to update chat title" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { messages, chatId }: AIChatRequestProps = await req.json();
  if (!chatId || !Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json(
      { error: "chatId and messages are required" },
      { status: 400 }
    );
  }
  const _chats = await db
    .select()
    .from(chats)
    .where(eq(chats.id, chatId))
    .execute();

  if (_chats.length === 1 && _chats[0].userId !== userId) {
    return NextResponse.json({ error: "Chat not found" }, { status: 404 });
  }

  const quota = await reserve(userId, "chat");
  if (!quota.ok) return quota.response;
  const { reservation } = quota;

  try {
    if (_chats.length != 1) {
      // first time chat, create chat.
      await db.insert(chats).values({
        userId: userId,
        id: chatId,
        title: uiMessageToString(messages[0]),
      });
    }

    const lastMessage = uiMessageToString(messages.at(-1) as UIMessage);

    const systemPrompt = ``;

    let isUserMessageInserted = false;

    const result = streamText({
      model: getChatModel(),
      messages: convertToModelMessages(messages),
      system: systemPrompt,
      abortSignal: req.signal,
      experimental_transform: smoothStream({
        delayInMs: 15,
        chunking: "word",
      }),
      onChunk: async () => {
        if (!isUserMessageInserted) {
          isUserMessageInserted = true;
          await db.insert(_messages).values({
            chatId: chatId,
            content: lastMessage,
            role: "user",
            userId: userId,
          });
        }
      },
      onError: () => {
        recordChatRequest(false);
        return reservation.refund();
      },
      onFinish: async () => {
        recordChatRequest(true);
        if (!isUserMessageInserted) await reservation.refund();
      },
      // No refund on abort: Gemini has already billed the input tokens.
    });

    return result.toUIMessageStreamResponse({
      onFinish: async (response) => {
        await db.insert(_messages).values({
          chatId: chatId,
          content: uiMessageToString(response.responseMessage),
          role: "assistant",
          userId: userId,
        });
      },
    });
  } catch (error) {
    await reservation.refund();
    throw error;
  }
}

export async function DELETE(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  try {
    const { chatId } = (await req.json()) as { chatId?: string };

    if (!chatId) {
      return NextResponse.json(
        { error: "chatId is required" },
        { status: 400 }
      );
    }

    // Ensure the chat belongs to the requesting user and delete it.
    await db
      .delete(chats)
      .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
      .execute();

    // Drizzle returns an array of results depending on driver; treat as success if no error thrown
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting chat:", error);
    return NextResponse.json(
      { error: "Failed to delete chat" },
      { status: 500 }
    );
  }
}
