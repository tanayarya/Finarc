import { cn } from "@/lib/utils";

function Block({ className }: { className?: string }) {
  return <div className={cn("surface p-5 md:p-6", className)}><Bar className="h-9 w-40" /><Bar className="mt-6 h-[calc(100%-4.5rem)] min-h-16 w-full rounded-2xl" /></div>;
}

function Bar({ className }: { className?: string }) {
  return <div className={cn("shimmer rounded-full", className)} />;
}

/** Placeholder in the same grid as the dashboard, so nothing jumps on load. */
export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 xl:grid-cols-12">
      <div className="surface p-6 md:col-span-2 md:p-7 xl:col-span-8">
        <Bar className="h-4 w-24" />
        <Bar className="mt-4 h-12 w-3/5 rounded-2xl" />
        <Bar className="mt-4 h-6 w-48" />
        <Bar className="mt-8 h-2.5 w-full" />
        <div className="mt-7 flex gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Bar key={i} className="h-10 w-28" />
          ))}
        </div>
      </div>
      <Block className="h-[360px] md:col-span-2 xl:col-span-4" />
      <div className="grid grid-cols-2 gap-3 md:col-span-2 md:gap-5 xl:col-span-12 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="surface h-[150px] p-4 md:p-5">
            <Bar className="h-7 w-24" />
            <Bar className="mt-4 h-7 w-3/4 rounded-xl" />
            <Bar className="mt-5 h-8 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <Block className="h-[420px] md:col-span-2 xl:col-span-8" />
      <Block className="h-[420px] md:col-span-2 xl:col-span-4" />
    </div>
  );
}
