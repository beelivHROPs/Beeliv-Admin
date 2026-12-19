import type { Metadata } from "next";
import { CoveragePage } from "@/components/admin/ops/coverage/CoveragePage";

export const metadata: Metadata = { title: "HR coverage" };

export default async function Page({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  return <CoveragePage clientId={clientId} />;
}
