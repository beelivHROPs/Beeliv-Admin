import type { Metadata } from "next";
import { PayFeesRoute } from "@/components/admin/payroll/PayFeesRoute";

export const metadata: Metadata = { title: "Payment account and fee" };

export default function Page() {
  return <PayFeesRoute />;
}
