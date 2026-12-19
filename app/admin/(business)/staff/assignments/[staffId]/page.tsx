import type { Metadata } from "next";
import { AssignmentPage } from "@/components/admin/staff/AssignmentPage";

export const metadata: Metadata = { title: "Assignment" };

export default async function Page({ params }: { params: Promise<{ staffId: string }> }) {
  const { staffId } = await params;
  return <AssignmentPage staffId={staffId} />;
}
