import type { Metadata } from "next";
import { PhoneAddPage } from "@/components/admin/phone/PhoneAddPage";

export const metadata: Metadata = { title: "Add" };

/** Phone "Add" page (the + in the bottom bar). The shell supplies which routes the role may open. */
export default function Page() {
  return <PhoneAddPage />;
}
