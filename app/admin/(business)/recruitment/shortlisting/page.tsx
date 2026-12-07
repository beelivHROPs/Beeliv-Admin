import { redirect } from "next/navigation";
import { sampleDataOn } from "@/lib/env/sample-data";
import type { Metadata } from "next";
import { ShortlistingList } from "@/components/admin/shortlisting/ShortlistingList";

export const metadata: Metadata = { title: "Shortlisting" };

export default function Page() {
  // Live: shortlisting is the Applicants "Shortlisted" tab (real data); this older page is preview-only.
  if (!sampleDataOn()) redirect("/admin/recruitment/applicants?stage=shortlisted");
  return <ShortlistingList />;
}
