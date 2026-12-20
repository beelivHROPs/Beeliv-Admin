import type { Metadata } from "next";
import { OpsCommandHome } from "@/components/admin/ops/home/OpsCommandHome";
import { LiveDesignedHome } from "@/components/admin/overview/LiveDesignedHome";
import { sampleDataOn } from "@/lib/env/sample-data";

export const metadata: Metadata = { title: "Operations Home" };

/**
 * Ops Home. Desktop/tablet: the ops-home-v2 board. Phone (<768px, Stage 3): the approved design sheet's Ops Home
 * (PA_OpsHome) only. Live sources on a live deployment; sample data only in the local prototype (teamAccessMode()).
 */
export default function OpsHomePage() {
  return (
    <>
      <div className="max-[767px]:hidden"><OpsCommandHome /></div>
      <LiveDesignedHome variant="ops" phoneOnly sample={sampleDataOn()} />
    </>
  );
}
