import { auth } from "@/lib/auth";
import { db } from "@/lib/db/db";
import { google } from "@ai-sdk/google";
import { generateText } from "ai";
import { chats, messages as _messages } from "@/lib/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { reserve } from "@/lib/usage/quota";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

// Cache configuration
export const dynamic = "force-dynamic";
export const revalidate = 0;

interface AIChatRequestProps {
  chatId: string;
  firstMessage?: string;
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const { chatId, firstMessage }: AIChatRequestProps = await req.json();
  if (!chatId) {
    return NextResponse.json({ error: "chatId is required" }, { status: 400 });
  }

  const _chats = await db
    .select()
    .from(chats)
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
    .execute();

  if (_chats.length != 1) {
    return NextResponse.json({ error: "Chat not found" }, { status: 404 });
  }

  const messages = await db
    .select()
    .from(_messages)
    .where(eq(_messages.chatId, chatId))
    .orderBy(asc(_messages.createdAt))
    .execute();

  let conversationText: string;
  if (messages.length > 0) {
    // Format all messages for the title generation
    conversationText = messages
      .map((msg) => `${msg.role}: ${msg.content}`)
      .join("\n");
  } else if (typeof firstMessage === "string" && firstMessage.trim().length > 0) {
    conversationText = `user: ${firstMessage.trim()}`;
  } else {
    return new NextResponse("No messages found", { status: 400 });
  }

  const systemPrompt = `Please create a title for this conversation based on the entire message thread.
Conversation:
${conversationText}

Instructions:
Titles must be 10 words or less.

The title should accurately reflect the conversation's main topic and overall theme.

Use an active voice.

Be concise and clear.

Do not use punctuation at the end of the title.`;

  const quota = await reserve(userId, "title");
  if (!quota.ok) return quota.response;

  try {
    const result = await generateText({
      model: google("gemini-3.5-flash-lite"),
      messages: [
        {
          role: "user",
          content: conversationText,
        },
      ],
      system: systemPrompt,
    });

    const newTitle = result.text.trim();

    // Update the chat title in the database
    await db
      .update(chats)
      .set({
        title: newTitle,
        updatedAt: new Date(),
      })
      .where(and(eq(chats.id, chatId), eq(chats.userId, userId)));

    // Return the generated title
    return NextResponse.json({ title: newTitle });
  } catch (error) {
    await quota.reservation.refund();
    console.error("Error generating title:", error);
    return NextResponse.json(
      { error: "Failed to generate title" },
      { status: 500 }
    );
  }
}
