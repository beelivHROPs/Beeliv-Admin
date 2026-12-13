import type { Metadata } from "next";
import { Suspense } from "react";
import { PayrollDetail } from "@/components/admin/payroll/PayrollDetail";

export const metadata: Metadata = { title: "Pay period" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="ap-shimmer h-[320px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading pay period" />}>
      <PayrollDetail id={id} />
    </Suspense>
  );
}
