import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listChats } from "@/lib/chat/list";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(req.url).searchParams;
  try {
    const page = await listChats({
      userId: session.user.id,
      cursor: params.get("cursor"),
      query: params.get("q"),
    });
    return NextResponse.json(page);
  } catch (error) {
    console.error("Error listing chats:", error);
    return NextResponse.json(
      { error: "Failed to list chats" },
      { status: 500 }
    );
  }
}
