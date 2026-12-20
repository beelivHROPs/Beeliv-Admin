"use client";

/** One client's HR coverage as a full page (lead 2026-12-19): the same content and controls as the side view. */
import { useRouter } from "next/navigation";
import { BackHeader, BackLink } from "@/components/admin/ops/assign/kit";
import { AdminState } from "@/components/admin/staff/parts";
import { useHrCoverage } from "@/lib/admin/ops/hr-coverage";
import { ClientCoverageSheet } from "./ClientCoverageSheet";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhoneCoverageClient } from "./PhoneCoverage";

const LIST = "/admin/ops/hr-coverage";

export function CoveragePage({ clientId }: { clientId: string }) {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneCoverageClient clientId={clientId} /> : <DesktopCoveragePage clientId={clientId} />;
}

function DesktopCoveragePage({ clientId }: { clientId: string }) {
  const router = useRouter();
  const live = useHrCoverage(true);
  const client = live.data?.clients.find((c) => c.clientId === clientId) ?? null;
  const status = live.status === "ready" && !client ? "empty" : live.status;
  return (
    <div className="mx-auto w-full max-w-[760px]">
      <BackHeader href={LIST} label="HR coverage" title={client?.name ?? "HR coverage"} />
      <BackLink href={LIST} label="HR coverage" />
      <AdminState status={status} title="HR coverage" what="this client's HR coverage" retry={live.retry}>
        {client && live.data ? (
          <div className="mt-4">
            <ClientCoverageSheet page client={client} coverage={live.data} onClose={() => router.push(LIST)} />
          </div>
        ) : status === "empty" ? <p className="ap-card mt-4 rounded-2xl p-5 text-[15px] text-(--ap-muted)">We couldn&rsquo;t find this client in HR coverage.</p> : null}
      </AdminState>
    </div>
  );
}
