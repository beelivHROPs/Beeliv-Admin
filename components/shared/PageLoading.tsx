import { Skeleton, SkeletonBusy, SkeletonCard } from "@/components/shared/Skeleton";

/**
 * Shown the moment a page is opened, while the server prepares it (lead 2026-12-30: fast page changes). Used by the
 * loading.tsx of every app area; the app's own header and menu stay on screen around it. Title, a row of three
 * tiles and one large card, in the app's own shimmer colours (.bv-sk). Same shape on phone, stacked.
 */
export function PageLoading() {
  return (
    <SkeletonBusy label="page" className="flex w-full flex-col gap-5 py-2">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-8 w-56 max-w-[70%] rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-[85%]" />
      </div>
      <div className="grid grid-cols-3 gap-4 max-[767px]:grid-cols-1 max-[767px]:gap-3">
        <SkeletonCard className="h-[104px] max-[767px]:h-[72px]" />
        <SkeletonCard className="h-[104px] max-[767px]:h-[72px]" />
        <SkeletonCard className="h-[104px] max-[767px]:h-[72px]" />
      </div>
      <SkeletonCard className="h-[360px] max-[767px]:h-[280px]" />
    </SkeletonBusy>
  );
}
