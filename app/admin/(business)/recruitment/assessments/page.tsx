import { redirect } from "next/navigation";
import { sampleDataOn } from "@/lib/env/sample-data";
import type { Metadata } from "next";
import { AssessmentsList } from "@/components/admin/assessments/AssessmentsList";

export const metadata: Metadata = { title: "Assessments" };

export default function Page() {
  // Live: assessments are Tests & forms (real data); this older page is preview-only.
  if (!sampleDataOn()) redirect("/admin/recruitment/tests");
  return <AssessmentsList />;
}
