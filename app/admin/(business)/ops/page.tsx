import type { Metadata } from "next";
import { OpsCommandHome } from "@/components/admin/ops/home/OpsCommandHome";

export const metadata: Metadata = { title: "Operations Home" };

/** Ops Home (ops-home-v2 board). Live sources on a live deployment; sample data only in the local prototype (teamAccessMode()). */
export default function OpsHomePage() {
  return <OpsCommandHome />;
}
