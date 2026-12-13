"use client";

/**
 * Pay period as a spreadsheet (lead 2026-12-13): numbered rows, gridlines, a header that stays put, a totals
 * footer and an Export button (CSV for Excel / Google Sheets). Each staff row opens their day-by-day breakdown
 * from Attendance for the same client, outlet and dates (date, shift, sign-in, sign-out, hours, status), so HR
 * can check the days against the pay. Nothing is calculated that the data does not hold: deductions and net pay
 * wait for Beeliv's rules. Bank details show in full to Admin (lead 2026-12-13).
 */
import { Fragment, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { ChevronDown, ChevronRight, Download } from "@/components/applicant/icons";
import { useAttendance } from "@/lib/admin/workforce/hooks";
import type { AttendanceRow, AttendanceStatus } from "@/lib/admin/workforce/types";
import { dayRate, downloadPeriodCsv, printPeriodPdf } from "@/lib/admin/payroll/export";
import { formatNaira, type PayrollBankDetail, type PayrollPeriod } from "@/lib/admin/payroll/types";

const TH = "sticky top-0 z-10 border-b border-r border-(--ap-line) bg-(--ap-line-2) px-3 py-2 text-left text-[12px] font-extrabold tracking-[0.04em] text-(--ap-muted) uppercase last:border-r-0";
const TD = "border-b border-r border-(--ap-line-2) px-3 py-2 align-middle last:border-r-0";

const STATUS: Record<AttendanceStatus, { label: string; cls: string }> = {
  present: { label: "On time", cls: "text-(--ap-ok)" },
  late: { label: "Late", cls: "text-(--ap-warn)" },
  absent: { label: "Absent", cls: "text-(--ap-rose)" },
  "on-leave": { label: "On leave", cls: "text-(--ap-muted)" },
  "not-yet": { label: "Not yet", cls: "text-(--ap-muted)" },
};

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }) : "–");
const hours = (a: string | null, b: string | null) => (a && b ? Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000) : null);
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

export function PayrollSheet({ p, banks }: { p: PayrollPeriod; banks: Map<string, PayrollBankDetail> | "none" | null }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const att = useAttendance({ search: "", tab: "all", from: p.periodStart, to: p.periodEnd, clientId: p.clientId, outletId: p.outletId ?? "", pageSize: 5000 });
  const byPerson = new Map<string, AttendanceRow[]>();
  for (const r of att.data?.rows ?? []) byPerson.set(r.staff.id, [...(byPerson.get(r.staff.id) ?? []), r]);
  const bankMap = banks instanceof Map ? banks : null;
  const showBank = banks !== "none";
  const cols = showBank ? 10 : 7;
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="dk-card overflow-clip" aria-labelledby="pay-sheet-h">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <h2 id="pay-sheet-h" className="dk-h2">Pay breakdown</h2>
          <p className="dk-sub mt-0.5">
            {p.lines.length} {p.lines.length === 1 ? "person" : "people"} · open a row to see each day from Attendance
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="ap-btn ap-btn-s h-10 px-4 text-[14px]" onClick={() => setOpen(open.size ? new Set() : new Set(p.lines.map((l) => l.id || l.personId)))} disabled={p.lines.length === 0}>
            {open.size ? "Close all days" : "Open all days"}
          </button>
          <ExportButtons disabled={p.lines.length === 0} onCsv={() => downloadPeriodCsv(p, bankMap)} onPdf={() => printPeriodPdf(p, bankMap)} />
        </div>
      </div>

      {p.lines.length === 0 ? (
        <p className="dk-sub px-6 pb-6">No staff lines on this pay period.</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto border-t border-(--ap-line)">
          <table className="w-full min-w-[1080px] border-separate border-spacing-0 text-[14px]">
            <thead>
              <tr>
                <th scope="col" className={`${TH} w-[44px] text-center`}>#</th>
                <th scope="col" className={TH}>Staff</th>
                <th scope="col" className={TH}>Role</th>
                <th scope="col" className={`${TH} text-right`}>Days</th>
                <th scope="col" className={`${TH} text-right`}>Day rate</th>
                <th scope="col" className={`${TH} text-right`}>Pay</th>
                {showBank ? (
                  <>
                    <th scope="col" className={TH}>Bank</th>
                    <th scope="col" className={TH}>Account name</th>
                    <th scope="col" className={TH}>Account number</th>
                  </>
                ) : null}
                <th scope="col" className={`${TH} w-[110px]`}>Attendance</th>
              </tr>
            </thead>
            <tbody>
              {p.lines.map((l, i) => {
                const key = l.id || l.personId;
                const b = bankMap?.get(l.personId);
                const rate = dayRate(l.amount, l.days);
                const isOpen = open.has(key);
                const rows = (byPerson.get(l.personId) ?? []).sort((a, z) => a.date.localeCompare(z.date));
                return (
                  <Fragment key={key}>
                    <tr className={`${i % 2 ? "bg-(--ap-tint-soft)" : "bg-(--ap-surface)"} hover:bg-[color-mix(in_srgb,var(--ap-violet)_6%,var(--ap-surface))]`}>
                      <td className={`${TD} text-center text-[12px] text-(--ap-faint) tabular-nums`}>{i + 1}</td>
                      <td className={TD}>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <AdminAvatar name={l.name} personId={l.personId} size={28} />
                          <b className="truncate text-(--ap-ink)">{l.name}</b>
                        </span>
                      </td>
                      <td className={`${TD} text-(--ap-ink-2)`}>{l.role || "–"}</td>
                      <td className={`${TD} text-right tabular-nums`}>{l.days ?? "–"}</td>
                      <td className={`${TD} text-right text-(--ap-ink-2) tabular-nums`}>{rate === null ? "–" : formatNaira(rate)}</td>
                      <td className={`${TD} text-right font-bold tabular-nums`}>{formatNaira(l.amount)}</td>
                      {showBank ? (
                        banks === null ? (
                          <td colSpan={3} className={TD}><span className="ap-shimmer block h-4 w-full rounded" aria-hidden="true" /></td>
                        ) : b ? (
                          <>
                            <td className={`${TD} text-(--ap-ink-2)`}>{b.bankName}</td>
                            <td className={`${TD} text-(--ap-ink-2)`}>{b.accountName}</td>
                            <td className={`${TD} font-mono tracking-wider tabular-nums`}>{b.accountNumber}</td>
                          </>
                        ) : (
                          <td colSpan={3} className={`${TD} text-(--ap-muted)`}>No bank account on file</td>
                        )
                      ) : null}
                      <td className={TD}>
                        <button type="button" onClick={() => toggle(key)} aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} ${l.name}'s days`} className="inline-flex items-center gap-1 text-[13px] font-bold text-(--ap-violet)">
                          {isOpen ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
                          {att.status === "loading" && !att.data ? "…" : rows.length}
                        </button>
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr>
                        <td colSpan={cols} className="border-b border-(--ap-line) bg-(--ap-bg) px-6 py-3">
                          {rows.length === 0 ? (
                            <p className="text-[13px] text-(--ap-muted)">{att.status === "loading" ? "Loading days…" : "No attendance records for this person in this pay period."}</p>
                          ) : (
                            <table className="w-full max-w-[860px] border-collapse text-[13px]">
                              <thead>
                                <tr className="text-left text-[11.5px] font-bold tracking-[0.04em] text-(--ap-muted) uppercase">
                                  <th className="py-1.5 pr-4">Date</th>
                                  <th className="py-1.5 pr-4">Shift</th>
                                  <th className="py-1.5 pr-4">Signed in</th>
                                  <th className="py-1.5 pr-4">Signed out</th>
                                  <th className="py-1.5 pr-4 text-right">Hours</th>
                                  <th className="py-1.5">Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {rows.map((r) => {
                                  const h = hours(r.checkIn, r.checkOut);
                                  const st = STATUS[r.status];
                                  return (
                                    <tr key={r.id} className="border-t border-(--ap-line-2)">
                                      <td className="py-1.5 pr-4 whitespace-nowrap text-(--ap-ink)">{dayLabel(r.date)}</td>
                                      <td className="py-1.5 pr-4 whitespace-nowrap text-(--ap-ink-2) tabular-nums">{r.shiftStart}–{r.shiftEnd}</td>
                                      <td className="py-1.5 pr-4 tabular-nums">{time(r.checkIn)}</td>
                                      <td className="py-1.5 pr-4 tabular-nums">{time(r.checkOut)}</td>
                                      <td className="py-1.5 pr-4 text-right tabular-nums">{h === null ? "–" : h.toFixed(1)}</td>
                                      <td className={`py-1.5 font-semibold ${st.cls}`}>
                                        {st.label}
                                        {r.flags.includes("left-early") ? <span className="ml-1.5 font-normal text-(--ap-muted)">· left early</span> : null}
                                        {r.flags.includes("no-check-out") ? <span className="ml-1.5 font-normal text-(--ap-muted)">· no sign-out</span> : null}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              {[
                { label: "Staff pay", value: p.staffPay, strong: false },
                { label: "Beeliv service fee", value: p.fee, strong: false },
                { label: "Total to pay", value: p.total, strong: true },
              ].map((t) => (
                <tr key={t.label} className="bg-(--ap-surface)">
                  <td className={TD} />
                  <td colSpan={4} className={`${TD} text-right ${t.strong ? "font-bold text-(--ap-ink)" : "text-(--ap-ink-2)"}`}>{t.label}</td>
                  <td className={`${TD} text-right tabular-nums ${t.strong ? "text-[16px] font-extrabold text-(--ap-ink)" : "font-bold"}`}>{formatNaira(t.value)}</td>
                  <td colSpan={cols - 6} className={TD} />
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

/** Export as CSV (spreadsheet) or PDF (print page, "Save as PDF"). Shared by the pay period page and the Payroll list. */
export function ExportButtons({ onCsv, onPdf, disabled = false }: { onCsv: () => void; onPdf: () => void; disabled?: boolean }) {
  return (
    <span role="group" aria-label="Export" className="inline-flex items-center overflow-hidden rounded-xl border border-(--ap-line) bg-(--ap-surface)">
      <span className="flex items-center gap-1.5 px-3 text-[13px] font-bold text-(--ap-muted)">
        <Download className="size-4" aria-hidden="true" /> Export
      </span>
      <button type="button" disabled={disabled} onClick={onCsv} className="h-10 border-l border-(--ap-line) px-3.5 text-[14px] font-bold text-(--ap-ink) hover:bg-(--ap-line-2) disabled:opacity-50">
        CSV
      </button>
      <button type="button" disabled={disabled} onClick={onPdf} className="h-10 border-l border-(--ap-line) px-3.5 text-[14px] font-bold text-(--ap-ink) hover:bg-(--ap-line-2) disabled:opacity-50">
        PDF
      </button>
    </span>
  );
}
