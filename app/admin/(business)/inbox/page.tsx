import type { Metadata } from "next";
import { InboxEntry } from "@/components/admin/inbox/PhoneInbox";

export const metadata: Metadata = { title: "Inbox" };

/** Phone: the design sheet's Inbox list (Stage 3). Desktop/tablet: the split view. */
export default function InboxPage() {
  return <InboxEntry />;
}
