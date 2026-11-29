import type { Metadata } from "next";
import { Suspense } from "react";
import { PayrollList } from "@/components/admin/payroll/PayrollList";

export const metadata: Metadata = { title: "Payroll" };

export default function Page() {
  // ?open=<period id> (from a staff record's Payroll tab) is read with useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense fallback={<div className="ap-shimmer h-[320px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading payroll" />}>
      <PayrollList />
    </Suspense>
  );
}
