import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LoginButton } from "@/app/(chats)/_components/LoginButton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function LoginPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/");

  return (
    <main className="flex h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md gap-8 py-12">
        <CardHeader className="flex flex-col items-center gap-2 text-center">
          <Image
            src="/favicon.svg"
            alt=""
            width={56}
            height={56}
            priority
            className="mb-2 size-14 rounded-2xl"
          />
          <CardTitle className="text-2xl font-bold tracking-tight">
            Welcome to TChat
          </CardTitle>
          <CardDescription>Sign in below to start chatting.</CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <LoginButton className="w-full max-w-[300px]" />
        </CardContent>
      </Card>
    </main>
  );
}
