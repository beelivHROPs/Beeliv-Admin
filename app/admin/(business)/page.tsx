import type { Metadata } from "next";
import { OverviewBody } from "@/components/admin/overview/OverviewBody";
import { LiveDesignedHome } from "@/components/admin/overview/LiveDesignedHome";
import { sampleDataOn } from "@/lib/env/sample-data";

export const metadata: Metadata = { title: "Home" };

/**
 * Live: the designed Home (desktop board + Stage 3 phone Home). Localhost sample mode: the sample desktop board, and on
 * phones the same Stage 3 phone Home fed by the localhost sample services (sampleDataOn is false on every live domain).
 */
export default function AdminOverviewPage() {
  if (!sampleDataOn()) return <LiveDesignedHome variant="hr" />;
  return (
    <>
      <div className="max-[767px]:hidden"><OverviewBody /></div>
      <LiveDesignedHome variant="hr" phoneOnly sample />
    </>
  );
}
