import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ClientRequestDetailView } from "@/components/admin/client-requests/ClientRequestDetailView";
import { sampleDataOn } from "@/lib/env/sample-data";

export const metadata: Metadata = { title: "Client Request" };

export default async function ClientRequestPage({ params }: { params: Promise<{ id: string }> }) {
  // Live: sample-data page; the real client staff requests live in the Inbox (sample ids do not map to Inbox cases).
  if (!sampleDataOn()) redirect("/admin/inbox");
  const { id } = await params;
  // Keyed by the internal request id, never by a BLV-* reference.
  return <ClientRequestDetailView id={id} />;
}
