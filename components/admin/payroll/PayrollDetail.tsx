"use client";

/**
 * One pay period, full page (/admin/clients/payroll/[id]), opened from "View full details" in the Payroll details
 * panel, the same way Attendance works (row -> side panel -> full page).
 * Desktop and tablet use the DETAIL pattern (components/admin/detail/DetailKit.tsx): header, step bar, stat cards,
 * the staff table with bank accounts, then the period facts and history on the right. Phones get a simple stacked
 * version (PhoneDetail pieces), since the panel's link is desktop only.
 * Read-only: status changes, edits and reminders stay in the Payroll panel ("Manage in Payroll").
 * Bank account numbers show in full to Admin (lead 2026-12-13; only NIN is sensitive). Live reads the bank accounts staff saved in Talent; when they cannot be opened, live says so
 * and never shows sample values.
 */
import Link from "next/link";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { DetailBack, DetailHeader, DetailTile, DK_GHOST, KvCard, RailCard, StatCard, StepBar, Timeline } from "@/components/admin/detail/DetailKit";
import { RestrictedPanel } from "@/components/admin/interviews/ui";
import { PhoneDetailHead, PhoneFacts } from "@/components/admin/PhoneDetail";
import { EmptyCard, DetailSkeleton } from "@/components/admin/workforce/states";
import { Wallet } from "@/components/client/icons";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { getPayrollPeriod, payrollBankDetails, usePayrollLoad } from "@/lib/admin/payroll/live";
import { bucketOf, feeLabel, formatNaira, sumKobo, type PayrollBankDetail, type PayrollPeriod } from "@/lib/admin/payroll/types";
import { dueLine, HISTORY_LABEL, longDay, PayrollChip, shortAt, stampAt } from "./parts";
import { PayrollBankCell } from "./PayrollBankCell";
import { PayrollSheet } from "./PayrollSheet";
import { PayrollEditSheet } from "./PayrollSheets";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhonePayPeriod } from "./PhonePayroll";
import { PaSkeleton } from "@/components/admin/phone/PaSkeleton";

export const PAYROLL_HREF = "/admin/clients/payroll";
export const payrollDetailHref = (id: string) => `${PAYROLL_HREF}/${encodeURIComponent(id)}`;

const STEPS = ["Draft", "Sent to client", "Payment reported", "Paid"] as const;
const stepOf = (p: PayrollPeriod): number => (p.status === "draft" ? 0 : p.status === "due" ? 1 : p.status === "reported" ? 2 : STEPS.length);

const days = (n: number | null) => (n === null ? "Not set" : `${n} ${n === 1 ? "day" : "days"}`);
const BANK_MISSING = "Bank details could not be loaded right now. Refresh the page to try again.";

export function PayrollDetail({ id }: { id: string }) {
  const live = usePayrollLoad(() => getPayrollPeriod(id), `payroll-detail:${id}`);
  const [editing, setEditing] = useState(false);
  const phone = useIsPhone();
  const period = live.data?.period ?? null;
  const ids = period ? period.lines.map((l) => l.personId).join(",") : "";
  const bank = usePayrollLoad(() => payrollBankDetails(ids ? ids.split(",") : []), `payroll-bank:${ids}`, !!period);

  if (live.status === "restricted") return <><Back /><RestrictedPanel title="Pay period" what="This pay period" /></>;
  if (live.status === "error") return <><Back /><ErrorPanel title="We could not load this pay period" retry={live.retry} /></>;
  if (live.status === "loading") return phone ? <PaSkeleton kind="detail" label="Loading pay period" /> : <><Back /><DetailSkeleton label="Loading pay period" /></>;
  if (!period) {
    return (
      <>
        <Back />
        <EmptyCard icon={Wallet} title="Pay period not found" description="This pay period does not exist, was deleted, or is outside the clients you look after." />
      </>
    );
  }

  const p = period;
  const manageHref = `${PAYROLL_HREF}?open=${encodeURIComponent(p.id)}`;
  // null while loading, "none" when there is no bank source (live) or it failed.
  const banks: Map<string, PayrollBankDetail> | "none" | null = bank.status === "ready" ? (bank.data ?? "none") : bank.status === "loading" ? null : "none";
  const where = p.outletName ?? "All outlets";
  const cancelled = p.status === "cancelled";
  const editSheet = editing ? <PayrollEditSheet period={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); live.retry(); }} /> : null;

  // Stage 3 phone (sheet PA_PayPeriod): amount card, staff rows, summary, section rows, one main action. Desktop below is untouched.
  if (phone) {
    return (
      <>
        <PhonePayPeriod p={p} canManage={!!live.data?.canManage} canRemind={!!live.data?.canRemind} banks={banks} bankNote={BANK_MISSING} onChanged={live.retry} />
      </>
    );
  }

  return (
    <div>
      <Back />
      {editSheet}

      {/* Phones: cover, status, the key numbers, then the staff list below. */}
      <PhoneDetailHead backHref={PAYROLL_HREF} backLabel="Payroll" visual={{ kind: "icon", icon: <Wallet /> }} title={p.clientName} status={<PayrollChip p={p} />} line={`${p.label} · ${where}`} />
      <PhoneFacts
        title="Pay period"
        rows={[
          { label: "Total staff", value: String(p.staffCount) },
          { label: "Staff pay", value: formatNaira(p.staffPay) },
          { label: feeLabel(p), value: formatNaira(p.fee) },
          { label: "Total to pay", value: formatNaira(p.total) },
          { label: "Due", value: longDay(p.dueDate) },
        ]}
      />

      <DetailHeader
        visual={<DetailTile icon={Wallet} />}
        title={`${p.clientName}, ${p.label}`}
        status={<PayrollChip p={p} />}
        line={[where, `${p.staffCount} staff`, p.reference].filter(Boolean).join(" · ")}
        actions={
          <>
            {/* Head of Operations and HR Managers (payroll.manage) edit right here (lead 2026-12-19); a paid period stays locked. */}
            {live.data?.canManage && p.status !== "paid" && p.status !== "cancelled" ? (
              <button type="button" onClick={() => setEditing(true)} className="ap-btn ap-btn-p">
                Edit pay period
              </button>
            ) : null}
            <Link href={manageHref} className={DK_GHOST}>
              Manage in Payroll
            </Link>
          </>
        }
      />

      {cancelled ? null : <StepBar label="Pay period progress" steps={STEPS} current={stepOf(p)} note={dueLine(p)} />}

      <div className="dk-stats mb-6 max-[767px]:hidden">
        <StatCard label="Total staff" value={p.staffCount} caption={where} />
        <StatCard label="Staff pay" value={formatNaira(p.staffPay)} caption={p.lines.some((l) => l.deductions.length) ? `After ${formatNaira(sumKobo(p.lines.map((l) => l.amount - l.net)))} deductions` : "All staff lines added up"} />
        <StatCard label="Beeliv service fee" value={formatNaira(p.fee)} caption={p.feePercent === null ? "Added to the staff pay" : `${Number(p.feePercent.toFixed(2))}% of staff pay, added on top`} />
        <StatCard label="Total to pay" value={formatNaira(p.total)} tone={bucketOf(p) === "overdue" ? "bad" : bucketOf(p) === "paid" ? "ok" : "plum"} note={bucketOf(p) === "overdue" ? `${p.daysLate} ${p.daysLate === 1 ? "day" : "days"} late` : bucketOf(p) === "paid" ? "Paid" : undefined} />
      </div>

      <div className="max-[767px]:hidden">
        {banks === "none" ? <p className="mb-3 rounded-xl bg-(--ap-tint-soft) px-3 py-2.5 text-[13.5px] text-(--ap-ink-2)">{BANK_MISSING}</p> : null}
        <PayrollSheet p={p} banks={banks} />
        <div className="mt-[22px] grid grid-cols-1 items-start gap-[22px] min-[1100px]:grid-cols-2">
              <KvCard
                title="Pay period"
                rows={[
                  { label: "Reference", value: p.reference },
                  { label: "Client", value: p.clientName },
                  { label: "Outlet", value: where },
                  { label: "Period", value: `${longDay(p.periodStart)} to ${longDay(p.periodEnd)}` },
                  { label: "Due", value: longDay(p.dueDate) },
                  { label: "Sent", value: p.sentAt ? shortAt(p.sentAt) : null },
                  { label: "Client says paid", value: p.reportedAt ? shortAt(p.reportedAt) : null },
                  { label: "Paid", value: p.paidAt ? shortAt(p.paidAt) : null },
                  { label: "Cancelled", value: p.cancelledAt ? shortAt(p.cancelledAt) : null },
                ]}
              >
                {p.cancelReason ? <p className="mt-3 rounded-xl bg-(--ap-line-2) px-3 py-2 text-[13.5px] text-(--ap-ink-2)">{p.cancelReason}</p> : null}
                {p.note ? <p className="mt-3 rounded-xl bg-(--ap-tint-soft) px-3 py-2 text-[13.5px] text-(--ap-ink-2)">{p.note}</p> : null}
              </KvCard>
              <RailCard title="History">
                <Timeline
                  empty="Nothing has happened to this pay period yet."
                  items={[...p.history].reverse().map((h, i) => ({
                    id: `${h.at}-${i}`,
                    title: HISTORY_LABEL[h.action] ?? "Updated",
                    sub: [`${h.by || "Beeliv team"} · ${stampAt(h.at)}`, h.note ?? ""].filter(Boolean).join(" · "),
                  }))}
                />
              </RailCard>
        </div>
      </div>

      {/* Phones: the staff list, one card per person (with account number). */}
      <section aria-label="Staff on this pay period" className="flex flex-col gap-3 min-[768px]:hidden">
        <h2 className="text-[17px] font-extrabold text-(--ap-ink)">Staff ({p.lines.length})</h2>
        {banks === "none" ? <p className="rounded-xl bg-(--ap-tint-soft) px-3 py-2.5 text-[13.5px] text-(--ap-ink-2)">{BANK_MISSING}</p> : null}
        {p.lines.map((l) => {
          const b = banks instanceof Map ? banks.get(l.personId) : undefined;
          return (
            <div key={l.id || l.personId} className="ap-card rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <AdminAvatar name={l.name} personId={l.personId} size={40} />
                <div className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-[15px]">{l.name}</b>
                  <span className="block truncate text-[13px] text-(--ap-muted)">{[l.role, l.days !== null ? days(l.days) : ""].filter(Boolean).join(" · ")}</span>
                </div>
                <b className="shrink-0 tabular-nums">{formatNaira(l.net)}</b>
              </div>
              {b ? (
                <div className="mt-3 border-t border-(--ap-line-2) pt-3 text-[13.5px] text-(--ap-ink-2)">
                  <span className="block">{b.bankName} · {b.accountName}</span>
                  <span className="mt-1 block">
                    <PayrollBankCell accountNumber={b.accountNumber} />
                  </span>
                </div>
              ) : null}
            </div>
          );
        })}
        <Link href={manageHref} className="ap-btn ap-btn-s mt-1 justify-center">
          Manage in Payroll
        </Link>
      </section>
    </div>
  );
}

function Back() {
  return <DetailBack href={PAYROLL_HREF} label="Payroll" />;
}
