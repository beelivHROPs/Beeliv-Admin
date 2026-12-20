import type { Metadata } from "next";
import { InboxCaseEntry } from "@/components/admin/inbox/PhoneThread";

export const metadata: Metadata = { title: "Case" };

/** Phones: the design sheet's conversation screen (Stage 3). Wide screens: the same inbox with this case selected. */
export default async function InboxCasePage({ params }: PageProps<"/admin/inbox/[id]">) {
  const { id } = await params;
  return <InboxCaseEntry id={id} />;
}
