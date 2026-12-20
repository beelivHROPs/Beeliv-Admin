import type { Metadata } from "next";
import { NotificationsEntry } from "@/components/admin/notifications/PhoneNotifications";

export const metadata: Metadata = { title: "Notifications" };

/** Phones: the design sheet's Notifications (Stage 3). Desktop: the shared notification list. */
export default function Page() {
  return <NotificationsEntry />;
}
