import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentDetailEntry } from "@/components/admin/sops-training/PhoneContentDetail";

export const metadata: Metadata = { title: "SOPs & Training" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<div className="ap-shimmer h-[320px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading" />}>
      <ContentDetailEntry id={id} />
    </Suspense>
  );
}
