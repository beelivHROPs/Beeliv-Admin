import type { Metadata } from "next";
import { LiveDocumentPage } from "@/components/admin/applicants/LiveDocumentPage";

export const metadata: Metadata = { title: "Document" };

export default async function ApplicantDocumentPage({ params }: { params: Promise<{ id: string; slot: string }> }) {
  const { id, slot } = await params;
  return <LiveDocumentPage applicationId={id} slot={slot} />;
}
