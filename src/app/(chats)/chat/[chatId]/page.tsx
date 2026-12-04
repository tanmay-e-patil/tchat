import { ChatShell } from "../../_components/ChatShell";

export default async function Page({
  params,
}: {
  params: Promise<{ chatId: string }>;
}) {
  const { chatId } = await params;
  return <ChatShell chatId={chatId} />;
}
