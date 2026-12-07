import { sampleDataOn } from "@/lib/env/sample-data";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AgreementsList } from "@/components/admin/ops/agreements/AgreementsList";

export const metadata: Metadata = { title: "Agreements and policies" };

export default function AgreementsPage() {
  // Live: agreements are read-only on Policies; editing comes in a later step.
  if (!sampleDataOn()) redirect("/admin/policies");
  return <AgreementsList />;
}
