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
import { Check, ChevronDown, Download } from "@/components/applicant/icons";
import { useAttendance } from "@/lib/admin/workforce/hooks";
import type { AttendanceRow, AttendanceStatus } from "@/lib/admin/workforce/types";
import { downloadPeriodCsv, printPeriodPdf } from "@/lib/admin/payroll/export";
import { feeLabel, formatNaira, sumKobo, type PayrollBankDetail, type PayrollDeduction, type PayrollPeriod } from "@/lib/admin/payroll/types";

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

/** The system's own count from Attendance: worked = on time + late. Compared with the days on the pay line. */
type Tally = { worked: number; late: number; absent: number; leave: number };
function tally(rows: AttendanceRow[]): Tally {
  const t = { worked: 0, late: 0, absent: 0, leave: 0 };
  for (const r of rows) {
    if (r.status === "present" || r.status === "late") t.worked += 1;
    if (r.status === "late") t.late += 1;
    if (r.status === "absent") t.absent += 1;
    if (r.status === "on-leave") t.leave += 1;
  }
  return t;
}
type Verdict = { ok: boolean; none?: boolean; text: string };
/** `records` = how many Attendance rows the person has in the period. None at all = nothing to check, not "not worked". */
function verdict(paid: number | null, worked: number, records: number): Verdict {
  if (records === 0) return { ok: false, none: true, text: "No attendance records" };
  if (paid === null) return { ok: false, text: "No days entered" };
  if (paid === worked) return { ok: true, text: "Matches" };
  const d = Math.abs(paid - worked);
  // Paid > worked: days paid with no attendance behind them. Paid < worked: days worked but not on the pay line.
  return { ok: false, text: `${d} ${d === 1 ? "day" : "days"} ${paid > worked ? "not worked" : "unpaid"}` };
}
function CheckChip({ v }: { v: Verdict }) {
  if (v.none) return <span className="inline-flex items-center rounded-full bg-(--ap-line-2) px-2.5 py-1 text-[12.5px] font-semibold whitespace-nowrap text-(--ap-muted)">{v.text}</span>;
  return v.ok ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--ap-ok)_12%,transparent)] px-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap text-(--ap-ok)">
      <Check className="size-3.5" aria-hidden="true" /> {v.text}
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-[color-mix(in_srgb,var(--ap-warn)_14%,transparent)] px-2.5 py-1 text-[12.5px] font-bold whitespace-nowrap text-(--ap-warn)" title={v.text === "No days entered" ? undefined : "Days on the pay line compared with days worked in Attendance (on time or late)"}>{v.text}</span>
  );
}

/** Allowances or deductions on one line: the total (green + / red −) with the reasons underneath; a dash when none. */
function EntriesCell({ items, sign, tone }: { items: PayrollDeduction[]; sign: "+" | "−"; tone: string }) {
  return (
    <td className="px-4 py-3.5 text-right tabular-nums" title={items.map((d) => `${d.reason}: ${formatNaira(d.amount)}`).join("\n") || undefined}>
      {items.length ? (
        <span className="leading-tight">
          <b className={tone}>{sign}{formatNaira(sumKobo(items.map((d) => d.amount)))}</b>
          <span className="block max-w-[180px] truncate text-[12px] text-(--ap-muted)">{items.map((d) => d.reason).join(", ")}</span>
        </span>
      ) : <span className="text-(--ap-muted)">–</span>}
    </td>
  );
}

/**
 * Clean list, not a gridded sheet (lead 2026-12-13: "so bad and unstructured"): five columns that fit the page
 * with no sideways scroll. Staff + role, days, salary, allowances, deductions, pay, bank account (number, then bank and name). Click a
 * row to see that person's days from Attendance underneath; click again to close.
 */
export function PayrollSheet({ p, banks }: { p: PayrollPeriod; banks: Map<string, PayrollBankDetail> | "none" | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const att = useAttendance({ search: "", tab: "all", from: p.periodStart, to: p.periodEnd, clientId: p.clientId, outletId: p.outletId ?? "", pageSize: 5000 });
  const byPerson = new Map<string, AttendanceRow[]>();
  for (const r of att.data?.rows ?? []) byPerson.set(r.staff.id, [...(byPerson.get(r.staff.id) ?? []), r]);
  const bankMap = banks instanceof Map ? banks : null;
  const showBank = banks !== "none";
  const cols = showBank ? 9 : 8;
  const ready = Boolean(att.data);
  const verdicts = ready ? p.lines.map((l) => { const r = byPerson.get(l.personId) ?? []; return verdict(l.days, tally(r).worked, r.length); }) : [];
  const checkable = verdicts.filter((v) => !v.none).length;
  const matches = verdicts.filter((v) => v.ok).length;
  const toCheck = checkable - matches;

  return (
    <section className="dk-card overflow-clip" aria-labelledby="pay-sheet-h">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
        <div>
          <h2 id="pay-sheet-h" className="dk-h2">Pay breakdown</h2>
          <p className="dk-sub mt-0.5">
            {p.lines.length} {p.lines.length === 1 ? "person" : "people"} · days checked against Attendance
          </p>
          {ready ? (
            checkable === 0 ? (
              <p className="mt-2 text-[14px] font-semibold text-(--ap-muted)">No attendance recorded for these dates, so days can&apos;t be checked</p>
            ) : (
              <p className={`mt-2 text-[14px] font-bold ${toCheck === 0 ? "text-(--ap-ok)" : "text-(--ap-warn)"}`}>
                {toCheck === 0 ? `${matches === p.lines.length ? "Everyone's" : `${matches} of ${p.lines.length}`} days match Attendance` : `${matches} of ${checkable} match Attendance · ${toCheck} to check`}
                {checkable < p.lines.length ? <span className="font-semibold text-(--ap-muted)"> · {p.lines.length - checkable} with no records</span> : null}
              </p>
            )
          ) : null}
        </div>
        <ExportButtons disabled={p.lines.length === 0} onCsv={() => downloadPeriodCsv(p, bankMap)} onPdf={() => printPeriodPdf(p, bankMap)} />
      </div>

      {p.lines.length === 0 ? (
        <p className="dk-sub px-6 pb-6">No staff lines on this pay period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] border-collapse text-[14px]">
            <thead className="border-y border-(--ap-line) bg-(--ap-line-2)">
              <tr>
                <th scope="col" className={`${TH} pl-6`}>Staff</th>
                <th scope="col" className={`${TH} text-right`}>Days</th>
                <th scope="col" className={`${TH} text-right`}>Salary</th>
                <th scope="col" className={`${TH} text-right`}>Allowances</th>
                <th scope="col" className={`${TH} text-right`}>Deductions</th>
                <th scope="col" className={`${TH} text-right`}>Pay</th>
                <th scope="col" className={`${TH} pl-6`}>Attendance check</th>
                {showBank ? <th scope="col" className={`${TH} pl-8`}>Bank account</th> : null}
                <th scope="col" className="w-[52px]"><span className="sr-only">Days</span></th>
              </tr>
            </thead>
            <tbody>
              {p.lines.map((l) => {
                const key = l.id || l.personId;
                const b = bankMap?.get(l.personId);
                const isOpen = open === key;
                const rows = (byPerson.get(l.personId) ?? []).sort((a, z) => a.date.localeCompare(z.date));
                const toggle = () => setOpen(isOpen ? null : key);
                const t = tally(rows);
                const v = verdict(l.days, t.worked, rows.length);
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
                      <td className="px-4 py-3.5 text-right text-(--ap-ink-2) tabular-nums">{formatNaira(l.salary)}</td>
                      <EntriesCell items={l.allowances} sign="+" tone="text-[#17703a]" />
                      <EntriesCell items={l.deductions} sign="−" tone="text-[#a3123a]" />
                      <td className="px-4 py-3.5 text-right font-bold text-(--ap-ink) tabular-nums">{formatNaira(l.net)}</td>
                      <td className="py-3.5 pr-4 pl-6">{ready ? <CheckChip v={v} /> : <span className="ap-shimmer block h-5 w-24 rounded-full" aria-hidden="true" />}</td>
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
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                              {[
                                ["Paid for", l.days ?? "–"],
                                ["Worked", t.worked],
                                ["Late", t.late],
                                ["Absent", t.absent],
                                ["On leave", t.leave],
                              ].map(([k, n]) => (
                                <span key={k} className="min-w-[64px]">
                                  <span className="block text-[11.5px] font-bold tracking-[0.05em] text-(--ap-muted) uppercase">{k}</span>
                                  <b className="block text-[20px] leading-tight font-bold text-(--ap-ink) tabular-nums">{n}</b>
                                </span>
                              ))}
                              <span className="ml-auto">{ready ? <CheckChip v={v} /> : null}</span>
                            </div>
                            {rows.length === 0 ? (
                              att.status === "loading" ? null : <p className="mt-2 text-[13px] text-(--ap-muted)">No attendance records for this person in this pay period.</p>
                            ) : (
                              <div className="mt-4 border-t border-(--ap-line-2) pt-3 text-[13px]">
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
                { label: feeLabel(p), value: p.fee, strong: false },
                { label: "Total to pay", value: p.total, strong: true },
              ].map((t) => (
                <tr key={t.label} className={t.strong ? "border-t border-(--ap-line)" : ""}>
                  <td colSpan={5} className={`py-2.5 pr-4 pl-6 text-right ${t.strong ? "pt-3.5 pb-5 font-bold text-(--ap-ink)" : "text-(--ap-muted)"}`}>{t.label}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${t.strong ? "pt-3.5 pb-5 text-[18px] font-extrabold text-(--ap-ink)" : "font-semibold text-(--ap-ink-2)"}`}>{formatNaira(t.value)}</td>
                  <td colSpan={cols - 6} />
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
