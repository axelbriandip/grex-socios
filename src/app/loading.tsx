import { Skeleton } from "@/components/ui/skeleton";

export default function RootLoading() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-muted/30 p-6">
      <div className="w-full max-w-md space-y-4">
        <Skeleton className="mx-auto h-10 w-40" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    </main>
  );
}
