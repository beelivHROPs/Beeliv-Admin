"use client";

/**
 * Pay period breakdown (lead 2026-12-13): one row per person, a totals footer and Export (CSV for Excel /
 * Google Sheets, or PDF). Each staff row opens their day-by-day breakdown
 * from Attendance for the same client, outlet and dates (date, shift, sign-in, sign-out, hours, status), so HR
 * can check the days against the pay. Nothing is calculated that the data does not hold: deductions and net pay
 * wait for Beeliv's rules. Bank details show in full to Admin (lead 2026-12-13).
 */
import { Fragment, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { ChevronDown, Download } from "@/components/applicant/icons";
import { useAttendance } from "@/lib/admin/workforce/hooks";
import type { AttendanceRow, AttendanceStatus } from "@/lib/admin/workforce/types";
import { dayRate, downloadPeriodCsv, printPeriodPdf } from "@/lib/admin/payroll/export";
import { formatNaira, type PayrollBankDetail, type PayrollPeriod } from "@/lib/admin/payroll/types";

const TH = "px-4 py-3 text-left text-[12px] font-bold tracking-[0.06em] text-(--ap-muted) uppercase";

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
/** One grid for the day list so every column lines up (date, shift, in, out, hours, status). */
const DAY_GRID = "grid grid-cols-[130px_110px_80px_80px_60px_minmax(0,1fr)] items-center gap-x-4";

/**
 * Clean list, not a gridded sheet (lead 2026-12-13: "so bad and unstructured"): five columns that fit the page
 * with no sideways scroll. Staff + role, days, day rate, pay, bank account (number, then bank and name). Click a
 * row to see that person's days from Attendance underneath; click again to close.
 */
export function PayrollSheet({ p, banks }: { p: PayrollPeriod; banks: Map<string, PayrollBankDetail> | "none" | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const att = useAttendance({ search: "", tab: "all", from: p.periodStart, to: p.periodEnd, clientId: p.clientId, outletId: p.outletId ?? "", pageSize: 5000 });
  const byPerson = new Map<string, AttendanceRow[]>();
  for (const r of att.data?.rows ?? []) byPerson.set(r.staff.id, [...(byPerson.get(r.staff.id) ?? []), r]);
  const bankMap = banks instanceof Map ? banks : null;
  const showBank = banks !== "none";
  const cols = showBank ? 6 : 5;

  return (
    <section className="dk-card overflow-clip" aria-labelledby="pay-sheet-h">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
        <div>
          <h2 id="pay-sheet-h" className="dk-h2">Pay breakdown</h2>
          <p className="dk-sub mt-0.5">
            {p.lines.length} {p.lines.length === 1 ? "person" : "people"} · click a person to see their days
          </p>
        </div>
        <ExportButtons disabled={p.lines.length === 0} onCsv={() => downloadPeriodCsv(p, bankMap)} onPdf={() => printPeriodPdf(p, bankMap)} />
      </div>

      {p.lines.length === 0 ? (
        <p className="dk-sub px-6 pb-6">No staff lines on this pay period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[14px]">
            <thead className="border-y border-(--ap-line) bg-(--ap-line-2)">
              <tr>
                <th scope="col" className={`${TH} pl-6`}>Staff</th>
                <th scope="col" className={`${TH} text-right`}>Days</th>
                <th scope="col" className={`${TH} text-right`}>Day rate</th>
                <th scope="col" className={`${TH} text-right`}>Pay</th>
                {showBank ? <th scope="col" className={`${TH} pl-8`}>Bank account</th> : null}
                <th scope="col" className="w-[52px]"><span className="sr-only">Days</span></th>
              </tr>
            </thead>
            <tbody>
              {p.lines.map((l) => {
                const key = l.id || l.personId;
                const b = bankMap?.get(l.personId);
                const rate = dayRate(l.amount, l.days);
                const isOpen = open === key;
                const rows = (byPerson.get(l.personId) ?? []).sort((a, z) => a.date.localeCompare(z.date));
                const toggle = () => setOpen(isOpen ? null : key);
                return (
                  <Fragment key={key}>
                    <tr onClick={toggle} className={`cursor-pointer border-b border-(--ap-line-2) transition-colors ${isOpen ? "bg-(--ap-tint-soft)" : "hover:bg-(--ap-tint-soft)"}`}>
                      <td className="py-3.5 pr-4 pl-6">
                        <span className="flex min-w-0 items-center gap-3">
                          <AdminAvatar name={l.name} personId={l.personId} size={36} />
                          <span className="min-w-0">
                            <b className="block truncate font-bold text-(--ap-ink)">{l.name}</b>
                            <span className="block truncate text-[13px] text-(--ap-muted)">{l.role || "No role"}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums">{l.days ?? "–"}</td>
                      <td className="px-4 py-3.5 text-right text-(--ap-ink-2) tabular-nums">{rate === null ? "–" : formatNaira(rate)}</td>
                      <td className="px-4 py-3.5 text-right font-bold text-(--ap-ink) tabular-nums">{formatNaira(l.amount)}</td>
                      {showBank ? (
                        <td className="py-3.5 pr-4 pl-8">
                          {banks === null ? (
                            <span className="ap-shimmer block h-4 w-40 rounded" aria-hidden="true" />
                          ) : b ? (
                            <>
                              <span className="block font-mono text-[14px] font-semibold tracking-wider text-(--ap-ink) tabular-nums">{b.accountNumber}</span>
                              <span className="block truncate text-[13px] text-(--ap-muted)">
                                {b.bankName} · {b.accountName}
                              </span>
                            </>
                          ) : (
                            <span className="text-[13px] text-(--ap-muted)">No bank account on file</span>
                          )}
                        </td>
                      ) : null}
                      <td className="pr-5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle();
                          }}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? "Hide" : "Show"} ${l.name}'s days`}
                          className="inline-grid size-8 place-items-center rounded-full text-(--ap-muted) hover:bg-(--ap-line-2) hover:text-(--ap-ink)"
                        >
                          <ChevronDown className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr className="border-b border-(--ap-line-2) bg-(--ap-tint-soft)">
                        <td colSpan={cols} className="px-6 pt-1 pb-5">
                          <div className="rounded-2xl border border-(--ap-line) bg-(--ap-surface) px-5 py-4">
                            <p className="text-[13px] text-(--ap-muted)">
                              <b className="font-bold text-(--ap-ink)">Days from Attendance</b> · {att.status === "loading" && !att.data ? "loading…" : `${rows.length} ${rows.length === 1 ? "day" : "days"} recorded`}
                              {l.days !== null && att.data && rows.length !== l.days ? <span className="text-(--ap-warn)"> · paid for {l.days}</span> : null}
                            </p>
                            {rows.length === 0 ? (
                              att.status === "loading" ? null : <p className="mt-2 text-[13px] text-(--ap-muted)">No attendance records for this person in this pay period.</p>
                            ) : (
                              <div className="mt-3 text-[13px]">
                                <div className={`${DAY_GRID} border-b border-(--ap-line-2) pb-2 text-[11.5px] font-bold tracking-[0.05em] text-(--ap-muted) uppercase`}>
                                  <span>Date</span>
                                  <span>Shift</span>
                                  <span>In</span>
                                  <span>Out</span>
                                  <span className="text-right">Hours</span>
                                  <span>Status</span>
                                </div>
                                {rows.map((r) => {
                                  const h = hours(r.checkIn, r.checkOut);
                                  const st = STATUS[r.status];
                                  const note = r.flags.includes("left-early") ? "left early" : r.flags.includes("no-check-out") ? "no sign-out" : "";
                                  return (
                                    <div key={r.id} className={`${DAY_GRID} border-b border-(--ap-line-2) py-2 last:border-b-0`}>
                                      <span className="text-(--ap-ink)">{dayLabel(r.date)}</span>
                                      <span className="text-(--ap-ink-2) tabular-nums">
                                        {r.shiftStart}–{r.shiftEnd}
                                      </span>
                                      <span className="tabular-nums">{time(r.checkIn)}</span>
                                      <span className="tabular-nums">{time(r.checkOut)}</span>
                                      <span className="text-right tabular-nums">{h === null ? "–" : h.toFixed(1)}</span>
                                      <span className={`font-semibold ${st.cls}`}>
                                        {st.label}
                                        {note ? <span className="font-normal text-(--ap-muted)"> · {note}</span> : null}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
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
                <tr key={t.label} className={t.strong ? "border-t border-(--ap-line)" : ""}>
                  <td colSpan={3} className={`py-2.5 pr-4 pl-6 text-right ${t.strong ? "pt-3.5 pb-5 font-bold text-(--ap-ink)" : "text-(--ap-muted)"}`}>{t.label}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${t.strong ? "pt-3.5 pb-5 text-[18px] font-extrabold text-(--ap-ink)" : "font-semibold text-(--ap-ink-2)"}`}>{formatNaira(t.value)}</td>
                  <td colSpan={cols - 4} />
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
