import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { LoginButton } from "@/app/(chats)/_components/LoginButton";

export default async function LoginPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/");

  return (
    <main className="flex h-screen items-center justify-center px-4">
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <Image src="/favicon.svg" alt="" width={56} height={56} priority className="size-14 rounded-2xl" />
        <h1 className="mt-6 text-2xl font-bold tracking-tight">Welcome to TChat</h1>
        <p className="mt-2 text-sm text-muted-foreground">Sign in below to start chatting.</p>
        <LoginButton text="Continue with Google" className="mt-8 h-11 w-full rounded-full font-semibold" />
      </div>
    </main>
  );
}
