"use client";
import { Suspense, use, useSyncExternalStore } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Session } from "@/lib/auth";
import Image from "next/image";
import type { UsageSnapshot } from "@/lib/usage/contract";

interface ProfileProps {
  session: Session;
  usagePromise: Promise<UsageSnapshot | null>;
}

const subscribeNoop = () => () => {};

function useIsClient() {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

function formatResetDescription(resetAt: string): string {
  const resetDate = new Date(resetAt);
  const now = new Date();
  const isSameDay =
    resetDate.getFullYear() === now.getFullYear() &&
    resetDate.getMonth() === now.getMonth() &&
    resetDate.getDate() === now.getDate();
  const dayLabel = isSameDay ? "today" : "tomorrow";
  const timeStr = resetDate.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return `Resets ${dayLabel} at ${timeStr}`;
}

function UsageCard({ usage }: { usage: UsageSnapshot | null }) {
  // The reset time is in the viewer's timezone, which the server doesn't know.
  const isClient = useIsClient();
  const percentage = usage
    ? Math.min(100, (usage.used / usage.limit) * 100)
    : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Message Usage</CardTitle>
        <CardDescription>
          {usage && isClient
            ? formatResetDescription(usage.resetAt)
            : "Resets daily"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="text-muted-foreground">Standard</span>
          <span className="font-medium">
            {usage ? `${usage.used}/${usage.limit}` : "—/—"}
          </span>
        </div>
        <Progress value={percentage} className="h-2" />
        <div className="mt-2 text-xs text-muted-foreground">
          {usage ? `${usage.remaining} messages remaining` : "Loading usage..."}
        </div>
        <div className="mt-4 text-xs text-muted-foreground">
          Each tool call (e.g. search grounding) used in a reply consumes an
          additional standard credit. Models may not always utilize enabled
          tools.
        </div>
      </CardContent>
    </Card>
  );
}

function ResolvedUsageCard({
  usagePromise,
}: {
  usagePromise: Promise<UsageSnapshot | null>;
}) {
  return <UsageCard usage={use(usagePromise)} />;
}

export default function Profile({ session, usagePromise }: ProfileProps) {
  const profileImageUrl = session.user.image?.replace("s96-c", "s384-c") ?? "";

  return (
    <div className="md:max-w-[20%] sm:w-full mx-8">
      <div className="flex flex-col justify-center items-center pii-blur">
        <Image
          src={profileImageUrl}
          alt={"Profile image"}
          width={192}
          height={192}
          className="rounded-full"
          unoptimized
          priority
        ></Image>
        <h1 className="mt-4 font-bold text-2xl">{session.user.name}</h1>
        <h2 className="text-accent-foreground text-sm mb-2">
          {session.user.email}
        </h2>
        <h2 className="text-accent-foreground text-xs bg-red-700 rounded-full p-2">
          Free Plan
        </h2>
      </div>
      <div className="mt-6">
        <Suspense fallback={<UsageCard usage={null} />}>
          <ResolvedUsageCard usagePromise={usagePromise} />
        </Suspense>
      </div>
    </div>
  );
}
