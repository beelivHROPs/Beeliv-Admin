import { redirect } from "next/navigation";
import { sampleDataOn } from "@/lib/env/sample-data";
import type { Metadata } from "next";
import { AssessmentDetailView } from "@/components/admin/assessments/AssessmentDetailView";

export const metadata: Metadata = { title: "Assessment" };

export default async function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  // Live: assessments are Tests & forms (real data); this older page is preview-only.
  if (!sampleDataOn()) redirect("/admin/recruitment/tests");
  const { id } = await params;
  return <AssessmentDetailView id={id} />;
}
