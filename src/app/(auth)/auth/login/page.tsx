import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isDevAuthEnabled } from "@/lib/env-guards";
import { LoginButton } from "@/app/(chats)/_components/LoginButton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DevLoginForm } from "./DevLoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/");

  const showDevLogin = isDevAuthEnabled();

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
            className="mb-2 size-14 rounded-xl"
          />
          <CardTitle className="text-2xl font-bold tracking-tight">
            Welcome to TChat
          </CardTitle>
          <CardDescription>Sign in below to start chatting.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4">
          <LoginButton className="w-full max-w-[300px]" />
          {showDevLogin && <DevLoginForm />}
        </CardContent>
      </Card>
    </main>
  );
}
