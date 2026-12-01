import type { Metadata } from "next";
import { InboxScreen } from "@/components/admin/inbox/InboxScreen";

export const metadata: Metadata = { title: "Case" };

/** Phones open a case full-screen here; wide screens show the same inbox with this case selected. */
export default async function InboxCasePage({ params }: PageProps<"/admin/inbox/[id]">) {
  const { id } = await params;
  return <InboxScreen caseId={id} />;
}
