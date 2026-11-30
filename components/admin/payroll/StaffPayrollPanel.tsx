"use client";

/**
 * Staff record -> Payroll tab (approved preview board section 5, Admin view): one person's pay across pay periods,
 * with the client each period belongs to. Rows open the period on the Payroll page. Live: payroll_admin_person; the prototype reads the sample periods (lib/admin/payroll/mock.ts).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/applicant/primitives";
import { Wallet } from "@/components/client/icons";
import { TH } from "@/components/admin/listKit";
import { rowOpenClick, rowOpenKey } from "@/components/admin/RowClick";
import { DCard } from "@/components/admin/staff/detail-kit";
import { personPayroll, usePayrollLoad } from "@/lib/admin/payroll/live";
import { formatNaira } from "@/lib/admin/payroll/types";
import { PayrollChip } from "./parts";

export const payrollPeriodHref = (periodId: string) => `/admin/clients/payroll?open=${encodeURIComponent(periodId)}`;

export function StaffPayrollPanel({ staffId }: { staffId: string }) {
  const router = useRouter();
  const live = usePayrollLoad(() => personPayroll(staffId), staffId);
  const rows = live.data ?? [];
  return (
    <DCard title="Payroll" hideTitleOnPhone>
      {live.status === "loading" ? (
        <p className="text-[14px] text-(--ap-muted)">Loading payroll...</p>
      ) : live.status === "restricted" ? (
        <p className="text-[14px] text-(--ap-muted)">Payroll isn&apos;t available to your account.</p>
      ) : live.status === "error" ? (
        <p className="text-[14px] text-(--ap-muted)">
          We could not load payroll.{" "}
          <button type="button" onClick={live.retry} className="font-bold text-(--ap-violet)">
            Try again
          </button>
        </p>
      ) : rows.length === 0 ? (
        <EmptyState icon={Wallet} title="No payroll yet" description="This person's pay shows here once they are on a pay period." />
      ) : (
        <div role="table" aria-label="Payroll">
          <div role="row" className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 border-b border-(--ap-line-2) px-2 pb-2 max-[767px]:hidden">
            <span role="columnheader" className={TH}>Period</span>
            <span role="columnheader" className={TH}>Client</span>
            <span role="columnheader" className={`${TH} text-right`}>Pay</span>
            <span role="columnheader" className={TH}>Status</span>
          </div>
          {rows.map((r) => {
            const open = () => router.push(payrollPeriodHref(r.periodId));
            return (
              <div key={r.periodId} role="row" onClick={rowOpenClick(open)} onKeyDown={rowOpenKey(open)} className="grid cursor-pointer grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-3 border-t border-(--ap-line-2) px-2 py-2.5 text-[14px] first:border-t-0 hover:bg-(--ap-tint-soft) max-[767px]:grid-cols-[minmax(0,1fr)_auto]">
                <div role="cell" className="min-w-0 leading-tight">
                  <Link href={payrollPeriodHref(r.periodId)} className="font-bold text-(--ap-ink) hover:text-(--ap-violet)">
                    {r.label}
                  </Link>
                  {r.days !== null ? <span className="block text-[12.5px] text-(--ap-muted)">{r.days} {r.days === 1 ? "day" : "days"} worked</span> : null}
                  <span className="block truncate text-[12.5px] text-(--ap-muted) min-[768px]:hidden">{r.clientName}</span>
                </div>
                <div role="cell" className="min-w-0 truncate text-(--ap-ink-2) max-[767px]:hidden">{r.clientName}</div>
                <div role="cell" className="text-right font-extrabold tabular-nums">{formatNaira(r.amount)}</div>
                <div role="cell" className="max-[767px]:col-span-2">
                  <PayrollChip p={r} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </DCard>
  );
}
