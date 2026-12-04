import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col lg:flex-row gap-4">
      <div className="md:max-w-[20%] sm:w-full mx-8 flex flex-col items-center gap-3">
        <Skeleton className="size-48 rounded-full" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-52" />
        <Skeleton className="mt-6 h-48 w-full rounded-xl" />
      </div>
      <div className="w-full px-4 lg:px-8 flex flex-col gap-8">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </div>
  );
}
