import type { Metadata } from "next";
import { Suspense } from "react";
import { AttendanceEntry } from "@/components/admin/workforce/AttendanceEntry";

export const metadata: Metadata = { title: "Attendance" };

export default function Page() {
  return (
    <Suspense fallback={<div className="ap-shimmer h-[320px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading Attendance" />}>
      <AttendanceEntry />
    </Suspense>
  );
}
