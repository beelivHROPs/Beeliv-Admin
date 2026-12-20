import type { Metadata } from "next";
import { PhoneMorePage } from "@/components/admin/phone/PhoneMorePage";

export const metadata: Metadata = { title: "More" };

/** Phone More page (sheet PA_More). The shell supplies the role's menu; desktop has the sidebar instead. */
export default function Page() {
  return <PhoneMorePage />;
}
