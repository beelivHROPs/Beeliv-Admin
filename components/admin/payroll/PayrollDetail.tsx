"use client";

/**
 * One pay period, full page (/admin/clients/payroll/[id]), opened from "View full details" in the Payroll details
 * panel, the same way Attendance works (row -> side panel -> full page).
 * Desktop and tablet use the DETAIL pattern (components/admin/detail/DetailKit.tsx): header, step bar, stat cards,
 * the staff table with bank accounts, then the period facts and history on the right. Phones get a simple stacked
 * version (PhoneDetail pieces), since the panel's link is desktop only.
 * Read-only: status changes, edits and reminders stay in the Payroll panel ("Manage in Payroll").
 * Bank account numbers are masked by default (PayrollBankCell). Live has no staff bank source yet, so live says so
 * and never shows sample values.
 */
import Link from "next/link";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { DetailBack, DetailGrid, DetailHeader, DetailTile, DK_GHOST, KvCard, RailCard, StatCard, StepBar, Timeline } from "@/components/admin/detail/DetailKit";
import { RestrictedPanel } from "@/components/admin/interviews/ui";
import { PhoneDetailHead, PhoneFacts } from "@/components/admin/PhoneDetail";
import { EmptyCard, DetailSkeleton } from "@/components/admin/workforce/states";
import { Wallet } from "@/components/client/icons";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { getPayrollPeriod, payrollBankDetails, payrollBankRevealAvailable, usePayrollLoad } from "@/lib/admin/payroll/live";
import { bucketOf, formatNaira, type PayrollBankDetail, type PayrollPeriod } from "@/lib/admin/payroll/types";
import { dueLine, HISTORY_LABEL, longDay, PayrollChip, shortAt, stampAt } from "./parts";
import { PayrollBankCell } from "./PayrollBankCell";

export const PAYROLL_HREF = "/admin/clients/payroll";
export const payrollDetailHref = (id: string) => `${PAYROLL_HREF}/${encodeURIComponent(id)}`;

const STEPS = ["Draft", "Sent to client", "Payment reported", "Paid"] as const;
const stepOf = (p: PayrollPeriod): number => (p.status === "draft" ? 0 : p.status === "due" ? 1 : p.status === "reported" ? 2 : STEPS.length);

const days = (n: number | null) => (n === null ? "Not set" : `${n} ${n === 1 ? "day" : "days"}`);
const BANK_MISSING = "Bank details are not available here yet. They will show once staff bank accounts are connected to payroll, with account numbers masked.";

export function PayrollDetail({ id }: { id: string }) {
  const live = usePayrollLoad(() => getPayrollPeriod(id), `payroll-detail:${id}`);
  const period = live.data?.period ?? null;
  const ids = period ? period.lines.map((l) => l.personId).join(",") : "";
  const bank = usePayrollLoad(() => payrollBankDetails(ids ? ids.split(",") : []), `payroll-bank:${ids}`, !!period);

  if (live.status === "restricted") return <><Back /><RestrictedPanel title="Pay period" what="This pay period" /></>;
  if (live.status === "error") return <><Back /><ErrorPanel title="We could not load this pay period" retry={live.retry} /></>;
  if (live.status === "loading") return <><Back /><DetailSkeleton label="Loading pay period" /></>;
  if (!period) {
    return (
      <>
        <Back />
        <EmptyCard icon={Wallet} title="Pay period not found" description="This pay period does not exist, was deleted, or is outside the clients you look after." />
      </>
    );
  }

  const p = period;
  const href = payrollDetailHref(p.id);
  const manageHref = `${PAYROLL_HREF}?open=${encodeURIComponent(p.id)}`;
  const revealable = payrollBankRevealAvailable();
  // null while loading, "none" when there is no bank source (live) or it failed.
  const banks: Map<string, PayrollBankDetail> | "none" | null = bank.status === "ready" ? (bank.data ?? "none") : bank.status === "loading" ? null : "none";
  const where = p.outletName ?? "All outlets";
  const cancelled = p.status === "cancelled";

  return (
    <div>
      <Back />

      {/* Phones: cover, status, the key numbers, then the staff list below. */}
      <PhoneDetailHead backHref={PAYROLL_HREF} backLabel="Payroll" visual={{ kind: "icon", icon: <Wallet /> }} title={p.clientName} status={<PayrollChip p={p} />} line={`${p.label} · ${where}`} />
      <PhoneFacts
        title="Pay period"
        rows={[
          { label: "Total staff", value: String(p.staffCount) },
          { label: "Staff pay", value: formatNaira(p.staffPay) },
          { label: "Beeliv service fee", value: formatNaira(p.fee) },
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
          <Link href={manageHref} className={DK_GHOST}>
            Manage in Payroll
          </Link>
        }
      />

      {cancelled ? null : <StepBar label="Pay period progress" steps={STEPS} current={stepOf(p)} note={dueLine(p)} />}

      <div className="dk-stats mb-6 max-[767px]:hidden">
        <StatCard label="Total staff" value={p.staffCount} caption={where} />
        <StatCard label="Staff pay" value={formatNaira(p.staffPay)} caption="All staff lines added up" />
        <StatCard label="Beeliv service fee" value={formatNaira(p.fee)} caption="Added to the staff pay" />
        <StatCard label="Total to pay" value={formatNaira(p.total)} tone={bucketOf(p) === "overdue" ? "bad" : bucketOf(p) === "paid" ? "ok" : "plum"} note={bucketOf(p) === "overdue" ? `${p.daysLate} ${p.daysLate === 1 ? "day" : "days"} late` : bucketOf(p) === "paid" ? "Paid" : undefined} />
      </div>

      <div className="max-[767px]:hidden">
        <DetailGrid
          main={
            <section className="dk-card dk-pad" aria-labelledby="pay-staff-h">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 id="pay-staff-h" className="dk-h2">
                  Staff on this pay period
                </h2>
                <span className="dk-sub">{p.lines.length} {p.lines.length === 1 ? "person" : "people"}</span>
              </div>
              {banks === "none" ? <p className="mb-3 rounded-xl bg-(--ap-tint-soft) px-3 py-2.5 text-[13.5px] text-(--ap-ink-2)">{BANK_MISSING}</p> : null}
              {p.lines.length === 0 ? (
                <p className="dk-sub">No staff lines on this pay period.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
                    <thead>
                      <tr className="border-b border-(--ap-line-2)">
                        <th scope="col" className="dk-cap py-2.5 pr-3 font-extrabold">Staff</th>
                        <th scope="col" className="dk-cap py-2.5 pr-3 font-extrabold">Days</th>
                        <th scope="col" className="dk-cap py-2.5 pr-3 text-right font-extrabold">Pay</th>
                        {banks === "none" ? null : (
                          <>
                            <th scope="col" className="dk-cap py-2.5 pr-3 pl-4 font-extrabold">Bank</th>
                            <th scope="col" className="dk-cap py-2.5 pr-3 font-extrabold">Account name</th>
                            <th scope="col" className="dk-cap py-2.5 font-extrabold">Account number</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {p.lines.map((l) => {
                        const b = banks instanceof Map ? banks.get(l.personId) : undefined;
                        return (
                          <tr key={l.id || l.personId} className="border-b border-(--ap-line-2) align-middle">
                            <td className="py-3 pr-3">
                              <span className="flex min-w-0 items-center gap-3">
                                <AdminAvatar name={l.name} personId={l.personId} size={36} />
                                <span className="min-w-0 leading-tight">
                                  <span className="dk-nm truncate">{l.name}</span>
                                  <span className="dk-sub block truncate">{l.role || "Role not set"}</span>
                                </span>
                              </span>
                            </td>
                            <td className="py-3 pr-3 whitespace-nowrap text-(--ap-ink-2)">{days(l.days)}</td>
                            <td className="py-3 pr-3 text-right font-bold whitespace-nowrap tabular-nums">{formatNaira(l.amount)}</td>
                            {banks === "none" ? null : banks === null ? (
                              <td colSpan={3} className="py-3 pl-4">
                                <span className="ap-shimmer block h-5 w-full rounded-md" aria-hidden="true" />
                              </td>
                            ) : b ? (
                              <>
                                <td className="py-3 pr-3 pl-4 text-(--ap-ink-2)">{b.bankName}</td>
                                <td className="py-3 pr-3 text-(--ap-ink-2)">{b.accountName}</td>
                                <td className="py-3">
                                  <PayrollBankCell name={l.name} last4={b.accountLast4} revealable={revealable} href={href} />
                                </td>
                              </>
                            ) : (
                              <td colSpan={3} className="py-3 pl-4 text-(--ap-muted)">No bank account on file</td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <dl className="m-0 mt-2 ml-auto max-w-[360px]">
                <div className="dk-kv">
                  <dt>Staff pay</dt>
                  <dd className="tabular-nums">{formatNaira(p.staffPay)}</dd>
                </div>
                <div className="dk-kv">
                  <dt>Beeliv service fee</dt>
                  <dd className="tabular-nums">{formatNaira(p.fee)}</dd>
                </div>
                <div className="dk-kv">
                  <dt className="font-bold text-(--ap-ink)!">Total to pay</dt>
                  <dd className="text-[16px] tabular-nums">{formatNaira(p.total)}</dd>
                </div>
              </dl>
              {banks instanceof Map ? <p className="mt-3 text-[13px] text-(--ap-muted)">Account numbers are masked. Revealing one needs a reason and is recorded in Activity.</p> : null}
            </section>
          }
          rail={
            <>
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
            </>
          }
        />
      </div>

      {/* Phones: the staff list, one card per person (masked account number). */}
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
                <b className="shrink-0 tabular-nums">{formatNaira(l.amount)}</b>
              </div>
              {b ? (
                <div className="mt-3 border-t border-(--ap-line-2) pt-3 text-[13.5px] text-(--ap-ink-2)">
                  <span className="block">{b.bankName} · {b.accountName}</span>
                  <span className="mt-1 block">
                    <PayrollBankCell name={l.name} last4={b.accountLast4} revealable={revealable} href={href} />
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
