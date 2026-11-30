import type { Metadata } from "next";
import { Suspense } from "react";
import { HrCoverageView } from "@/components/admin/ops/coverage/HrCoverageView";

export const metadata: Metadata = { title: "HR coverage" };

export default function HrCoveragePage() {
  // useSearchParams (the Quick chip and search live in the URL) needs a Suspense boundary.
  return (
    <Suspense fallback={<div className="ap-shimmer h-[320px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading HR coverage" />}>
      <HrCoverageView />
    </Suspense>
  );
}
