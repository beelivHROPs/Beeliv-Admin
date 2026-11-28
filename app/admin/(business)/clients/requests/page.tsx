import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ClientRequestsList } from "@/components/admin/client-requests/ClientRequestsList";
import { sampleDataOn } from "@/lib/env/sample-data";

export const metadata: Metadata = { title: "Client Requests" };

export default function Page() {
  // Live: this page is still sample data and duplicates the real client staff requests in the Inbox, so it sends
  // people there. Previews keep the sample page unchanged.
  if (!sampleDataOn()) redirect("/admin/inbox");
  return (
    <Suspense fallback={<div className="ap-shimmer h-[320px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading Client Requests" />}>
      <ClientRequestsList />
    </Suspense>
  );
}
