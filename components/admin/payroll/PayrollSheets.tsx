"use client";

/**
 * Admin Payroll sheets (approved preview board "payroll-preview.html", section 2):
 *  - PayrollEditSheet: new / edit pay period. Client, outlet (optional), month, due date, a breakdown pre-filled from the
 *    client's current placements (payroll_admin_staff) with each person's salary, allowances and deductions from their
 *    staff record (payroll_ledger_2), the Beeliv fee as a % of staff pay after deductions, a live total and an optional note.
 *  - PayrollDetailsSheet: amount hero, breakdown, status select (Due / Paid), Send reminder, history, Edit.
 * Both use the right-side drawer pattern of Assignment details. The database re-checks every rule.
 */
import Link from "next/link";
import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { ADMIN_THEME } from "@/components/admin/AdminShell";
import { useIsClient } from "@/components/applicant/motion";
import { useDialogFocus } from "@/lib/a11y/useDialogFocus";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { DatePicker } from "@/components/applicant/form-fields";
import { Check, Pencil, Plus, X } from "@/components/applicant/icons";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { ClientAvatar } from "@/components/client/ClientAvatar";
import { toast } from "@/components/ui/toast";
import { attendanceDays, loadPlacementChoices, payrollStaff, remindPayroll, removePayroll, setPayrollStatus, type PlacementChoice } from "@/lib/admin/payroll/live";
import { feeKobo, koboToNaira, loadPrefill, parsePercent, percentText, savePayrollWithLedger, type LedgerEntry, type Prefill } from "@/lib/admin/payroll/ledger";
import { bucketOf, formatNaira, sumKobo, type PayrollPeriod, type PayrollStaffOption } from "@/lib/admin/payroll/types";
import { explainCaught } from "@/lib/shared/error-messages";
import { Drawer, dueLine, FIELD_LABEL, HISTORY_LABEL, PayrollChip, SECTION_LABEL, stampAt } from "./parts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ALL = "__all";
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

/** "YYYY-MM" -> label "December 2026", first and last day. */
function monthParts(ym: string) {
  const m = /^(\d{4})-(\d{2})/.exec(ym);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { label: `${MONTHS[mo - 1]} ${y}`, start: `${m[1]}-${m[2]}-01`, end: `${m[1]}-${m[2]}-${String(last).padStart(2, "0")}` };
}
/** "1,450,000" / "1450000.5" -> number, or null when not a valid amount. Empty counts as missing. */
function parseMoney(v: string, pattern: RegExp): number | null {
  const t = v.replace(/[,\s₦]/g, "");
  return pattern.test(t) ? Number(t) : null;
}

/** Keeps what was typed as a tidy amount: digits with thousands commas, an optional "." and up to 2 decimals. */
function tidyMoney(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  const intPart = (whole.replace(/^0+(?=\d)/, "") || (cleaned.startsWith(".") ? "0" : "")).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return rest.length ? `${intPart}.${rest.join("").slice(0, 2)}` : intPart;
}

/** Amount box: a fixed ₦ at the front and commas added as you type (1,000,000). */
export function MoneyInput({ value, onChange, invalid, id, label, compact = false }: { value: string; onChange: (v: string) => void; invalid?: boolean; id?: string; label: string; compact?: boolean }) {
  return (
    <div className={`relative ${compact ? "" : "w-full"}`}>
      <span aria-hidden="true" className={`pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-bold text-(--ap-muted) ${compact ? "text-[14px]" : "text-[15px]"}`}>&#8358;</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={invalid || undefined}
        className={`ap-input pl-8! text-right font-bold tabular-nums ${compact ? "h-10! text-[14px]" : ""} ${invalid ? "border-(--ap-rose)!" : ""}`}
        placeholder="0"
        value={tidyMoney(value)}
        onChange={(e) => onChange(tidyMoney(e.target.value))}
      />
    </div>
  );
}

type DedDraft = { key: string; reason: string; amount: string };
/**
 * One staff line. `amount` = salary (pay before allowances), `ledger` = the allowances / deductions recorded on the staff
 * record that this period takes (payroll_ledger_2), `deds` = extra deductions typed here. Pay = salary + allowances -
 * ledger deductions - extra deductions. `auto` = the salary the pre-fill put in (replaced again only while untouched).
 */
type LineDraft = { key: string; personId: string; name: string; role: string; days: string; amount: string; deds: DedDraft[]; ledger: LedgerEntry[]; auto: string | null; autoDays: string | null };
let dedSeq = 0;
const newDed = (reason = "", amount = ""): DedDraft => ({ key: `d${++dedSeq}`, reason, amount });
const draftFrom = (o: { personId: string; name: string; role: string }, days = "", amount = "", deds: DedDraft[] = []): LineDraft => ({ key: o.personId, personId: o.personId, name: o.name, role: o.role, days, amount, deds, ledger: [], auto: null, autoDays: null });
const ledgerSum = (l: LineDraft, kind: "allowance" | "deduction") => l.ledger.filter((e) => e.kind === kind).reduce((n, e) => n + e.amountKobo, 0) / 100;
const nairaText = (kobo: number) => String(koboToNaira(kobo));

/** Days worked from attendance check-ins for the month, filled in while the box is empty or still the filled-in value. */
function fillDays(lines: LineDraft[], days: Map<string, number> | null): LineDraft[] {
  if (!days) return lines;
  return lines.map((l) => {
    const d = String(days.get(l.personId) ?? 0);
    return l.days.trim() === "" || l.days === l.autoDays ? { ...l, days: d, autoDays: d } : l;
  });
}

/**
 * New period: each line takes the person's pending entries and (while the salary box is untouched) their salary.
 * Editing a saved draft (once): entries already linked to it are split back out of the saved pay and deductions, and
 * entries recorded since are added.
 */
function applyPrefill(lines: LineDraft[], pre: Prefill, periodId: string | null): LineDraft[] {
  const by = new Map(pre.items.map((i) => [i.personId, i]));
  return lines.map((l) => {
    const item = by.get(l.personId);
    if (!item) return { ...l, ledger: [] };
    if (periodId) {
      const linked = item.entries.filter((e) => e.periodId === periodId);
      const linkedAllow = linked.filter((e) => e.kind === "allowance").reduce((n, e) => n + e.amountKobo, 0) / 100;
      const deds = [...l.deds];
      for (const e of linked.filter((x) => x.kind === "deduction")) {
        const i = deds.findIndex((d) => d.reason.trim() === e.reason.trim().slice(0, 80) && parseMoney(d.amount, MONEY) === e.amountKobo / 100);
        if (i >= 0) deds.splice(i, 1);
      }
      const base = parseMoney(l.amount, MONEY);
      return { ...l, ledger: item.entries, deds, amount: base !== null && base >= linkedAllow ? String(sumKobo([base, -linkedAllow])) : l.amount };
    }
    const salary = item.salaryKobo ? nairaText(item.salaryKobo) : null;
    const untouched = l.amount.trim() === "" || l.amount === l.auto;
    return { ...l, ledger: item.entries, ...(salary && untouched ? { amount: tidyMoney(salary), auto: tidyMoney(salary) } : {}) };
  });
}

/* ======================================================================
 * New / edit pay period
 * ====================================================================== */

/** "Attendance: 20 days", amber when it differs from what was typed. A hint only: HR decides, nothing is blocked. */
function AttendanceDaysNote({ typed, recorded }: { typed: string; recorded: number }) {
  const t = typed.trim();
  const differs = /^\d{1,2}$/.test(t) && Number(t) !== recorded;
  return (
    <p className={`m-0 mt-1.5 text-[12.5px] ${differs ? "font-semibold text-(--ap-warn)" : "text-(--ap-muted)"}`}>
      Attendance: {recorded} {recorded === 1 ? "day" : "days"}
      {differs ? ". This is different from what you typed." : ""}
    </p>
  );
}

export function PayrollEditSheet({ period, onClose, onSaved, asPage = false }: { period: PayrollPeriod | null; onClose: () => void; onSaved: (p: PayrollPeriod) => void; asPage?: boolean }) {
  const uid = useId();
  const editing = !!period;
  const [clients, setClients] = useState<PlacementChoice[] | null>(null);
  const [clientsFailed, setClientsFailed] = useState(false);
  const [clientId, setClientId] = useState(period?.clientId ?? "");
  const [outletId, setOutletId] = useState(period?.outletId ?? ALL);
  const [month, setMonth] = useState(period ? period.periodStart.slice(0, 7) : "");
  const [due, setDue] = useState(period?.dueDate ?? "");
  // Beeliv fee as a % of staff pay after deductions (lead 2026-12-29). A saved period's % is worked back from its fee.
  const [pct, setPct] = useState(period && period.staffPay > 0 ? String(Math.round((period.fee / period.staffPay) * 10_000) / 100) : period ? "0" : "");
  // A period saved before the fee was a % keeps its exact fee until someone types a new %.
  const [fixedFee, setFixedFee] = useState<number | null>(() => {
    if (!period || period.fee === 0) return null;
    const p = period.staffPay > 0 ? Math.round((period.fee / period.staffPay) * 10_000) / 100 : null;
    return p !== null && feeKobo(Math.round(period.staffPay * 100), p) === Math.round(period.fee * 100) ? null : period.fee;
  });
  const pctTouched = useRef(!!period);
  const [prefill, setPrefill] = useState<{ key: string; data: Prefill | null } | null>(null);
  const prefillRef = useRef<{ key: string; data: Prefill } | null>(null);
  const editApplied = useRef(false);
  const [note, setNote] = useState(period?.note ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() => (period?.lines ?? []).map((l) => draftFrom(l, l.days === null ? "" : String(l.days), String(l.amount), l.deductions.map((d) => newDed(d.reason, String(d.amount))))));
  const [staffResult, setStaffResult] = useState<{ key: string; items: PayrollStaffOption[]; failed: boolean } | null>(null);
  const [attended, setAttended] = useState<{ key: string; days: Map<string, number> | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  // Editing keeps the saved lines; picking another client or outlet refills them from that client's placements.
  const refill = useRef(!editing);

  useEffect(() => {
    let cancelled = false;
    loadPlacementChoices().then(
      (c) => !cancelled && setClients(c),
      () => !cancelled && setClientsFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    const key = `${clientId}|${outletId}`;
    payrollStaff(clientId, outletId === ALL ? null : outletId).then(
      (items) => {
        if (cancelled) return;
        setStaffResult({ key, items, failed: false });
        if (refill.current) {
          const fresh = items.map((o) => draftFrom(o));
          const pre = prefillRef.current;
          const att = attendedRef.current;
          const withLedger = pre && pre.key.startsWith(`${key}|`) ? applyPrefill(fresh, pre.data, null) : fresh;
          setLines(att && att.key.startsWith(`${key}|`) ? fillDays(withLedger, att.days) : withLedger);
        }
        refill.current = true;
      },
      () => !cancelled && setStaffResult({ key, items: [], failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [clientId, outletId]);

  // Salaries, pending allowances / deductions and the starting fee % for this client and month (payroll_ledger_2).
  useEffect(() => {
    const p = monthParts(month);
    if (!clientId) return;
    let cancelled = false;
    const key = `${clientId}|${outletId}|${month}`;
    loadPrefill(clientId, outletId === ALL ? null : outletId, p?.end ?? null, period?.id ?? null).then(
      (data) => {
        if (cancelled) return;
        prefillRef.current = { key, data };
        setPrefill({ key, data });
        if (!pctTouched.current && data.feePercent !== null) setPct(String(data.feePercent));
        if (!period) setLines((ls) => applyPrefill(ls, data, null));
        else if (!editApplied.current && period.status === "draft" && clientId === period.clientId) {
          editApplied.current = true;
          setLines((ls) => applyPrefill(ls, data, period.id));
        }
      },
      () => !cancelled && setPrefill({ key, data: null }),
    );
    return () => {
      cancelled = true;
    };
  }, [clientId, outletId, month, period]);
  const pre = prefill?.key === `${clientId}|${outletId}|${month}` ? prefill.data : null;

  // Days worked come from attendance check-ins for the month and fill themselves in (lead 2026-12-29). HR can still
  // change a number; the attendance figure stays beside it, amber when what was typed differs.
  const attendedRef = useRef<{ key: string; days: Map<string, number> | null } | null>(null);
  useEffect(() => {
    const p = monthParts(month);
    if (!clientId || !p) return;
    let cancelled = false;
    const key = `${clientId}|${outletId}|${month}`;
    attendanceDays(clientId, outletId === ALL ? null : outletId, p.start, p.end).then((days) => {
      if (cancelled) return;
      attendedRef.current = { key, days };
      setAttended({ key, days });
      setLines((ls) => fillDays(ls, days));
    });
    return () => {
      cancelled = true;
    };
  }, [clientId, outletId, month]);
  const attendedDays = attended?.key === `${clientId}|${outletId}|${month}` ? attended.days : null;

  // The saved client stays choosable even if it is no longer active.
  const clientOptions = useMemo(() => {
    const list = clients ?? [];
    if (period && !list.some((c) => c.id === period.clientId)) return [{ id: period.clientId, name: period.clientName, outlets: period.outletId ? [{ id: period.outletId, name: period.outletName ?? "Outlet" }] : [] }, ...list];
    return list;
  }, [clients, period]);
  const client = clientOptions.find((c) => c.id === clientId);
  const outletOptions = [{ value: ALL, label: "All outlets" }, ...(client?.outlets ?? []).map((o) => ({ value: o.id, label: o.name }))];
  const current = staffResult?.key === `${clientId}|${outletId}` ? staffResult : null;
  const staffState: "idle" | "loading" | "error" = !clientId ? "idle" : !current ? "loading" : current.failed ? "error" : "idle";
  const options = current?.items ?? [];
  const addable = options.filter((o) => !lines.some((l) => l.personId === o.personId));

  const salaries = lines.map((l) => parseMoney(l.amount, MONEY));
  // Pay before deductions = salary + recorded allowances (what payroll_admin_save stores as the line amount).
  const amounts = lines.map((l, i) => (salaries[i] === null ? null : sumKobo([salaries[i]!, ledgerSum(l, "allowance")])));
  const pctValue = pct.trim() === "" ? 0 : parsePercent(pct);
  const dedAmounts = lines.map((l) => l.deds.map((d) => parseMoney(d.amount, MONEY)));
  const dedTotals = dedAmounts.map((ds, i) => sumKobo([...ds.map((a) => a ?? 0), ledgerSum(lines[i], "deduction")]));
  const grossPay = sumKobo(amounts.map((a) => a ?? 0));
  const deductionsTotal = sumKobo(dedTotals);
  const staffPay = sumKobo([grossPay, -deductionsTotal]);
  const feeValue = fixedFee !== null ? fixedFee : pctValue === null ? null : feeKobo(Math.round(staffPay * 100), pctValue) / 100;
  const total = sumKobo([staffPay, feeValue ?? 0]);
  const daysOk = lines.every((l) => l.days.trim() === "" || (/^\d{1,2}$/.test(l.days.trim()) && Number(l.days) <= 62));
  const mp = monthParts(month);
  const problems = [
    !clientId && "Choose a client.",
    !mp && "Choose the pay period month.",
    !due && "Choose a due date.",
    amounts.some((a) => a === null) && "Enter the salary for every staff member (numbers only, up to 2 decimals).",
    !daysOk && "Days worked must be a whole number from 0 to 62.",
    lines.some((l, i) => l.deds.some((d, j) => d.reason.trim().length < 2 || d.reason.trim().length > 80 || !(dedAmounts[i][j] && dedAmounts[i][j]! > 0))) && "Each deduction needs a reason and an amount.",
    lines.some((l) => l.deds.length + l.ledger.filter((e) => e.kind === "deduction").length > 10) && "A staff member can have at most 10 deductions in one pay period.",
    lines.some((_, i) => dedTotals[i] > (amounts[i] ?? 0)) && "Deductions can't be more than that person's pay.",
    pctValue === null && "Enter the Beeliv fee from 0 to 100% (up to 2 decimals), or leave it empty.",
    note.length > 500 && "Keep the note to 500 characters.",
  ].filter((x): x is string => !!x);

  const patchLine = (key: string, p: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const canSend = !period || period.status === "draft";

  async function save(send: boolean) {
    setTried(true);
    setError(null);
    if (problems.length || !mp) return;
    if (send && lines.length === 0 && (feeValue ?? 0) === 0) {
      setError("Add at least one staff line or a service fee before sending this to the client.");
      return;
    }
    if (send) {
      const ok = await confirmAction({
        tone: "neutral",
        title: `Send ${formatNaira(total)} to ${client?.name ?? "the client"}?`,
        description: `${mp.label} payroll, due ${due ? dueText(due) : ""}.`,
        points: ["The client sees the amount, the due date and the full breakdown.", "Reminders go out automatically before and after the due date."],
        confirmLabel: "Send to client",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const item = await savePayrollWithLedger({
        id: period?.id ?? null,
        expectedRevision: period?.revision ?? null,
        clientId,
        outletId: outletId === ALL ? null : outletId,
        label: mp.label,
        start: mp.start,
        end: mp.end,
        due,
        fee: feeValue ?? 0,
        note: note.trim() || null,
        lines: lines.map((l, i) => ({
          personId: l.personId,
          days: l.days.trim() === "" ? null : Number(l.days),
          amount: amounts[i] ?? 0,
          deductions: [
            ...l.ledger.filter((e) => e.kind === "deduction").map((e) => ({ reason: e.reason.trim().slice(0, 80), amount: e.amountKobo / 100 })),
            ...l.deds.map((d, j) => ({ reason: d.reason.trim(), amount: dedAmounts[i][j] ?? 0 })),
          ],
        })),
        send,
      }, fixedFee !== null ? null : pctValue, lines.flatMap((l) => l.ledger.map((e) => e.id)));
      toast.add({ title: send ? "Sent to the client" : editing ? "Pay period saved" : "Saved as a draft", description: `${item.clientName} · ${item.label} · ${formatNaira(item.total)}`, type: "success" });
      onSaved(item);
    } catch (e) {
      setError(explainCaught(e, "That could not be saved. Nothing was changed."));
    } finally {
      setBusy(false);
    }
  }


  const partClient = (
    <>
      <span className={`${FIELD_LABEL} mt-0!`}>Client</span>
      {clientsFailed ? (
        <p className="text-[14px] text-(--ap-rose)">We could not load your clients. Close this and try again.</p>
      ) : (
        <SelectMenu
          label="Client"
          value={clientId}
          placeholder={clients ? "Choose a client" : "Loading clients..."}
          onChange={(v) => {
            refill.current = true;
            setClientId(v);
            setOutletId(ALL);
          }}
          options={clientOptions.map((c) => ({ value: c.id, label: c.name }))}
        />
      )}
      <span className={FIELD_LABEL}>Outlet</span>
      <SelectMenu
        label="Outlet"
        value={outletId}
        onChange={(v) => {
          refill.current = true;
          setOutletId(v);
        }}
        options={outletOptions}
      />
      <label htmlFor={`${uid}-m`} className={FIELD_LABEL}>
        Pay period
      </label>
      <DatePicker id={`${uid}-m`} mode="month" title="Pay period" value={month} onChange={setMonth} placeholder="Choose a month" />
      {mp ? <p className="mt-1.5 text-[12.5px] text-(--ap-muted)">{mp.label}: {dueText(mp.start)} to {dueText(mp.end)}</p> : null}
    </>
  );
  const partStaff = (
    <>
      {asPage ? null : (
        <div className={`${FIELD_LABEL} flex flex-wrap items-baseline gap-x-1.5`}>
          Breakdown <span className="font-semibold text-(--ap-muted)">(salaries, allowances and deductions filled in from each staff record)</span>
        </div>
      )}
      {!clientId ? (
        <p className="text-[14px] text-(--ap-muted)">Choose a client to fill in their staff.</p>
      ) : staffState === "loading" ? (
        <div className="ap-shimmer h-24 rounded-xl" role="status" aria-label="Loading staff" />
      ) : (
        <>
          {staffState === "error" ? <p className="mb-2 text-[13px] text-(--ap-rose)">We could not load this client&apos;s staff. You can still edit the lines below.</p> : null}
          {lines.length === 0 ? (
            <p className="text-[14px] text-(--ap-muted)">No staff lines. {addable.length ? "Add staff below." : "This client has no staff placed right now."}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {lines.map((l, i) => {
                const badAmount = tried && salaries[i] === null;
                return (
                  <li key={l.key} className="border-t border-(--ap-line-2) py-2.5 first:border-t-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 leading-tight">
                        <b className="block truncate text-[14px]">{l.name}</b>
                        <span className="block truncate text-[12.5px] text-(--ap-muted)">{l.role || "Role not set"}</span>
                      </div>
                      <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.name}`} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-(--ap-muted) hover:bg-(--ap-line-2)">
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-[124px_minmax(0,1fr)] gap-2">
                      <label className="block">
                        <span className="sr-only">Days worked by {l.name}</span>
                        <input inputMode="numeric" className="ap-input h-10! text-[14px]" placeholder="Days worked" value={l.days} onChange={(e) => patchLine(l.key, { days: e.target.value })} />
                      </label>
                      <label className="block">
                        <span className="sr-only">Salary for {l.name} in Naira</span>
                        <MoneyInput compact label={`Salary for ${l.name}`} invalid={badAmount} value={l.amount} onChange={(v) => patchLine(l.key, { amount: v })} />
                      </label>
                    </div>
                    {attendedDays ? <AttendanceDaysNote typed={l.days} recorded={attendedDays.get(l.personId) ?? 0} /> : null}
                    {l.auto === null && pre && !pre.items.find((x) => x.personId === l.personId)?.salaryKobo && !period ? (
                      <p className="m-0 mt-1.5 text-[12.5px] text-(--ap-muted)">Salary not set on {l.name.split(" ")[0]}&apos;s staff record. Type it here, or set it there once.</p>
                    ) : null}
                    {l.ledger.map((e) => (
                      <div key={e.id} className="mt-1.5 flex items-center gap-2 text-[13.5px]">
                        <span className={`shrink-0 font-bold tabular-nums ${e.kind === "allowance" ? "text-(--ap-ok)" : "text-(--ap-rose)"}`}>{e.kind === "allowance" ? "+" : "−"}{formatNaira(e.amountKobo / 100)}</span>
                        <span className="min-w-0 flex-1 truncate text-(--ap-ink-2)">{e.reason}</span>
                        <button type="button" onClick={() => patchLine(l.key, { ledger: l.ledger.filter((x) => x.id !== e.id) })} aria-label={`Leave ${e.reason} for a later pay period`} title="Leave for a later pay period" className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-(--ap-muted) hover:bg-(--ap-line-2)">
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {l.deds.map((d) => (
                      <div key={d.key} className="mt-2 grid grid-cols-[minmax(0,1fr)_124px_36px] items-center gap-2">
                        <label className="block">
                          <span className="sr-only">Deduction reason for {l.name}</span>
                          <input className="ap-input h-10! text-[14px]" placeholder="Deduction reason, e.g. Lateness" maxLength={80} value={d.reason} onChange={(e) => patchLine(l.key, { deds: l.deds.map((x) => (x.key === d.key ? { ...x, reason: e.target.value } : x)) })} />
                        </label>
                        <MoneyInput compact label={`Deduction amount for ${l.name}`} invalid={tried && !(parseMoney(d.amount, MONEY) ?? 0)} value={d.amount} onChange={(v) => patchLine(l.key, { deds: l.deds.map((x) => (x.key === d.key ? { ...x, amount: v } : x)) })} />
                        <button type="button" onClick={() => patchLine(l.key, { deds: l.deds.filter((x) => x.key !== d.key) })} aria-label={`Remove this deduction for ${l.name}`} className="inline-flex size-9 items-center justify-center rounded-lg text-(--ap-muted) hover:bg-(--ap-line-2)">
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      {l.deds.length < 10 ? (
                        <button type="button" onClick={() => patchLine(l.key, { deds: [...l.deds, newDed()] })} className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[13px] font-bold text-(--ap-violet) hover:bg-(--ap-line-2)">
                          <Plus className="size-3.5" aria-hidden="true" /> Add deduction
                        </button>
                      ) : <span />}
                      {l.deds.length || l.ledger.length ? <span className="text-[13px] text-(--ap-muted)">Pay <b className="text-(--ap-ink) tabular-nums">{formatNaira(sumKobo([amounts[i] ?? 0, -dedTotals[i]]))}</b></span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {addable.length ? (
            <div className="mt-2">
              <SelectMenu label="Add staff" value="" placeholder="Add staff" icon={<Plus className="size-4 text-(--ap-violet)" aria-hidden="true" />} onChange={(v) => { const o = addable.find((x) => x.personId === v); if (o) setLines((ls) => [...ls, draftFrom(o)]); }} options={addable.map((o) => ({ value: o.personId, label: o.role ? `${o.name} · ${o.role}` : o.name }))} />
            </div>
          ) : null}
        </>
      )}
    </>
  );
  const partFee = (
    <>
      <label htmlFor={`${uid}-f`} className={asPage ? `${FIELD_LABEL} mt-0!` : FIELD_LABEL}>
        Beeliv fee
      </label>
      <div className="relative w-full">
        <input id={`${uid}-f`} inputMode="decimal" autoComplete="off" aria-invalid={(tried && pctValue === null) || undefined} className={`ap-input pr-9! text-right font-bold tabular-nums ${tried && pctValue === null ? "border-(--ap-rose)!" : ""}`} placeholder="0"
          value={pct} onChange={(e) => { pctTouched.current = true; setFixedFee(null); setPct(e.target.value.replace(/[^0-9.]/g, "").slice(0, 6)); }} />
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[15px] font-bold text-(--ap-muted)">%</span>
      </div>
      <p className="mt-1.5 text-[12.5px] text-(--ap-muted)">
        {fixedFee !== null ? `Kept at ${formatNaira(fixedFee)} from when this period was saved. Type a % to change it. ` : pre?.feePercent !== null && pre?.feePercent !== undefined
          ? `Of staff pay after deductions. Starts at ${pre.feeSource === "client" ? "this client's fee" : "your fee"} (${percentText(pre.feePercent)}). `
          : pre ? "Of staff pay after deductions. No fee added yet: add it under Payment account, or type it here. " : "Of staff pay after deductions. "}
        {pre?.feePercent !== null && pre?.feePercent !== undefined && pctValue !== pre.feePercent ? (
          <button type="button" onClick={() => { setFixedFee(null); setPct(String(pre.feePercent)); }} className="font-bold text-(--ap-violet)">Back to {percentText(pre.feePercent!)}</button>
        ) : null}
      </p>

      <div className="mt-4 rounded-xl bg-(--ap-tint-soft) px-4 py-3">
        {deductionsTotal > 0 ? (
          <>
            <div className="flex justify-between text-[14px] text-(--ap-ink-2)">
              <span>Pay before deductions</span>
              <span className="tabular-nums">{formatNaira(grossPay)}</span>
            </div>
            <div className="mt-1 flex justify-between text-[14px] text-(--ap-ink-2)">
              <span>Deductions</span>
              <span className="tabular-nums">−{formatNaira(deductionsTotal)}</span>
            </div>
          </>
        ) : null}
        <div className={`${deductionsTotal > 0 ? "mt-1 " : ""}flex justify-between text-[14px] text-(--ap-ink-2)`}>
          <span>Staff pay</span>
          <span className="tabular-nums">{formatNaira(staffPay)}</span>
        </div>
        <div className="mt-1 flex justify-between text-[14px] text-(--ap-ink-2)">
          <span>Beeliv fee{pctValue ? ` (${percentText(pctValue)})` : ""}</span>
          <span className="tabular-nums">{formatNaira(feeValue ?? 0)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t-2 border-(--ap-line) pt-2 text-[16px]">
          <b>Total to pay</b>
          <b className="tabular-nums" aria-live="polite">{formatNaira(total)}</b>
        </div>
      </div>
      <p className="mt-1.5 text-[12.5px] text-(--ap-muted)">Each amount is editable; the total adds itself up. The client sees this breakdown.</p>
    </>
  );
  const partDue = (
    <>
      <label htmlFor={`${uid}-d`} className={asPage ? `${FIELD_LABEL} mt-0!` : FIELD_LABEL}>
        Due date
      </label>
      <DatePicker id={`${uid}-d`} title="Due date" value={due} onChange={setDue} placeholder="Choose a date" />

      <label htmlFor={`${uid}-n`} className={FIELD_LABEL}>
        Note for the client (optional)
      </label>
      <textarea id={`${uid}-n`} className="ap-input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
    </>
  );
  const partErrors = (
    <>
      {tried && problems.length ? (
        <ul role="alert" className="mt-3 list-disc pl-5 text-[14px] font-semibold text-(--ap-rose)">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">
          {error}
        </p>
      ) : null}
    </>
  );
  const title = editing ? "Edit pay period" : "New pay period";

  // Stage 3 phone: its own page in the approved form layout (PA_JobNew): numbered steps, one main pill at the end.
  if (asPage) {
    const steps: [string, string, ReactNode][] = [
      ["Client and month", "Who pays and for which month", partClient],
      ["Staff", "Salaries, allowances and deductions from each staff record", partStaff],
      ["Fee and total", "Beeliv fee and what the client pays", partFee],
      ["Due date and note", "When it is due, and a note for the client", partDue],
    ];
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <h1 className="pa-h1 text-[24px]!">{title}</h1>
        {steps.map(([t, sub, body], i) => (
          <section key={t} aria-label={t} className="pa-card" style={{ padding: 16 }}>
            <div className="mb-3 flex items-center gap-2.5">
              <span aria-hidden="true" className="flex size-[26px] flex-none items-center justify-center rounded-full bg-(--admin-primary) text-[13px] font-bold text-white">{i + 1}</span>
              <span className="min-w-0 flex-1"><b className="pa-nm block text-[16px]!">{t}</b><span className="pa-sub block">{sub}</span></span>
            </div>
            {body}
          </section>
        ))}
        {partErrors}
        <div className="mt-1 flex flex-col gap-3">
          {canSend ? (
            <>
              <button type="button" disabled={busy} onClick={() => save(true)} className="pa-pbtn">{busy ? "Working..." : "Send to client"}</button>
              <button type="button" disabled={busy} onClick={() => save(false)} className="pa-gbtn w-full">Save as draft</button>
            </>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => save(false)} className="pa-pbtn">{busy ? "Working..." : "Save changes"}</button>
              <button type="button" disabled={busy} onClick={onClose} className="pa-gbtn w-full">Cancel</button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Desktop (design board DK_NewPayPeriod): a wide centred pop-up with the Staff / Salary / Allowances / Deductions /
  // Pay table and the totals on the right.
  return (
    <PayPeriodModal
      title={title}
      subtitle={[client?.name, outletId === ALL ? (client ? "All outlets" : "") : outletOptions.find((o) => o.value === outletId)?.label, mp?.label].filter(Boolean).join(" · ")}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose} className="ap-btn ap-btn-s h-[46px] px-5 text-[15px] font-semibold">Cancel</button>
          {canSend ? (
            <>
              <button type="button" disabled={busy} onClick={() => save(false)} className="ap-btn ap-btn-s h-[46px] px-5 text-[15px] font-semibold">Save draft</button>
              <button type="button" disabled={busy} onClick={() => save(true)} className="ap-btn ap-btn-p h-[46px] px-6 text-[15px] font-semibold text-white!">{busy ? "Working..." : "Send to client"}</button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={() => save(false)} className="ap-btn ap-btn-p h-[46px] px-6 text-[15px] font-semibold text-white!">{busy ? "Working..." : "Save changes"}</button>
          )}
        </>
      }
    >
      {!editing ? (
        <div className="grid grid-cols-3 gap-3.5">
          <div>
            <span className={`${MODAL_LABEL}`}>Client</span>
            {clientsFailed ? <p className="text-[14px] text-(--ap-rose)">We could not load your clients.</p> : (
              <SelectMenu label="Client" value={clientId} placeholder={clients ? "Choose a client" : "Loading clients..."} onChange={(v) => { refill.current = true; setClientId(v); setOutletId(ALL); }} options={clientOptions.map((c) => ({ value: c.id, label: c.name }))} />
            )}
          </div>
          <div>
            <span className={MODAL_LABEL}>Outlet</span>
            <SelectMenu label="Outlet" value={outletId} onChange={(v) => { refill.current = true; setOutletId(v); }} options={outletOptions} />
          </div>
          <div>
            <label htmlFor={`${uid}-mm`} className={MODAL_LABEL}>Month</label>
            <DatePicker id={`${uid}-mm`} mode="month" title="Pay period" value={month} onChange={setMonth} placeholder="Choose a month" />
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-3.5">
        <div>
          <span className={MODAL_LABEL}>Period</span>
          <div className="ap-input flex items-center text-(--ap-ink-2)" aria-readonly="true">{mp ? periodText(mp.start, mp.end) : "Choose a month"}</div>
        </div>
        <div>
          <label htmlFor={`${uid}-dd`} className={MODAL_LABEL}>Payment due</label>
          <DatePicker id={`${uid}-dd`} title="Payment due" value={due} onChange={setDue} placeholder="Choose a date" />
        </div>
        <div>
          <label htmlFor={`${uid}-ff`} className={MODAL_LABEL}>Beeliv fee</label>
          <div className="relative w-full">
            <input id={`${uid}-ff`} inputMode="decimal" autoComplete="off" aria-invalid={(tried && pctValue === null) || undefined} className={`ap-input pr-9! font-bold tabular-nums ${tried && pctValue === null ? "border-(--ap-rose)!" : ""}`} placeholder="0"
              value={pct} onChange={(e) => { pctTouched.current = true; setFixedFee(null); setPct(e.target.value.replace(/[^0-9.]/g, "").slice(0, 6)); }} />
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[15px] font-bold text-(--ap-muted)">%</span>
          </div>
        </div>
      </div>
      <p className="-mt-1.5 text-[13.5px] text-(--ap-muted)">
        Filled from each person&apos;s salary and their pending allowances and deductions.{" "}
        {fixedFee !== null ? `Fee kept at ${formatNaira(fixedFee)} from when this period was saved; type a % to change it.` : pre?.feePercent !== null && pre?.feePercent !== undefined ? `Fee starts at ${pre.feeSource === "client" ? "this client's fee" : "the fee you added in Payment account"} (${percentText(pre.feePercent)}).` : pre ? "No Beeliv fee added yet: add it in Payment account, or type it here." : ""}
        {pre?.feePercent !== null && pre?.feePercent !== undefined && pctValue !== pre.feePercent ? (
          <> <button type="button" onClick={() => { setFixedFee(null); setPct(String(pre.feePercent)); }} className="font-bold text-(--ap-violet)">Back to {percentText(pre.feePercent!)}</button></>
        ) : null}
      </p>

      {!clientId ? (
        <p className="text-[14px] text-(--ap-muted)">Choose a client to fill in their staff.</p>
      ) : staffState === "loading" ? (
        <div className="ap-shimmer h-40 rounded-xl" role="status" aria-label="Loading staff" />
      ) : (
        <div>
          {staffState === "error" ? <p className="mb-2 text-[13px] text-(--ap-rose)">We could not load this client&apos;s staff. You can still edit the lines below.</p> : null}
          {lines.length === 0 ? (
            <p className="text-[14px] text-(--ap-muted)">No staff lines. {addable.length ? "Add staff below." : "This client has no staff placed right now."}</p>
          ) : (
            <table className="w-full border-collapse text-[14.5px]">
              <thead>
                <tr className="text-[12px] font-extrabold tracking-[.08em] text-(--ap-muted) uppercase">
                  <th className="border-b border-(--ap-line) px-2.5 py-2 text-left">Staff</th>
                  <th className="border-b border-(--ap-line) px-2.5 py-2 text-right">Salary</th>
                  <th className="border-b border-(--ap-line) px-2.5 py-2 text-right">Allowances</th>
                  <th className="border-b border-(--ap-line) px-2.5 py-2 text-right">Deductions</th>
                  <th className="border-b border-(--ap-line) px-2.5 py-2 text-right">Pay</th>
                  <th className="w-10 border-b border-(--ap-line)"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const allow = ledgerSum(l, "allowance");
                  const allowWhy = l.ledger.filter((e) => e.kind === "allowance").map((e) => `${e.reason} ${formatNaira(e.amountKobo / 100)}`).join(", ");
                  const dedWhy = [...l.ledger.filter((e) => e.kind === "deduction").map((e) => `${e.reason} ${formatNaira(e.amountKobo / 100)}`), ...l.deds.map((d) => d.reason)].filter(Boolean).join(", ");
                  const cell = "px-2.5 pt-3 pb-1.5";
                  return (
                    <Fragment key={l.key}>
                    <tr className="align-middle">
                      <td className={cell}>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <AdminAvatar name={l.name} personId={l.personId} size={36} />
                          <span className="min-w-0 leading-tight">
                            <b className="block truncate text-[14.5px]">{l.name}</b>
                            <span className="block truncate text-[13px] text-(--ap-muted)">{l.role || "Role not set"}</span>
                          </span>
                        </span>
                      </td>
                      <td className={`w-[170px] ${cell}`}>
                        <MoneyInput compact label={`Salary for ${l.name}`} invalid={tried && salaries[i] === null} value={l.amount} onChange={(v) => patchLine(l.key, { amount: v })} />
                      </td>
                      <td className={`${cell} text-right font-bold text-(--ap-ok) tabular-nums`} title={allowWhy || undefined}>{allow ? `+${formatNaira(allow)}` : <span className="font-normal text-(--ap-faint)">—</span>}</td>
                      <td className={`${cell} text-right font-bold text-(--ap-rose) tabular-nums`} title={dedWhy || undefined}>{dedTotals[i] ? `−${formatNaira(dedTotals[i])}` : <span className="font-normal text-(--ap-faint)">—</span>}</td>
                      <td className={`${cell} text-right tabular-nums`}><b>{formatNaira(sumKobo([amounts[i] ?? 0, -dedTotals[i]]))}</b></td>
                      <td className="pt-3 pb-1.5 text-right">
                        <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.name}`} className="inline-flex size-9 items-center justify-center rounded-lg text-(--ap-muted) hover:bg-(--ap-line-2)">
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    {/* Breakdown: days worked (with attendance), each allowance / deduction and its reason, extra deductions. */}
                    <tr>
                      <td colSpan={6} className="border-b border-(--ap-line-2) pr-2.5 pb-3 pl-[56px]">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
                          <label className="inline-flex items-center gap-2 text-(--ap-muted)">
                            Days worked
                            <input inputMode="numeric" aria-label={`Days worked by ${l.name}`} className="ap-input h-8! w-[64px] px-2! text-center text-[13px]" placeholder="—" value={l.days} onChange={(e) => patchLine(l.key, { days: e.target.value })} />
                          </label>
                          {attendedDays ? (
                            /^\d{1,2}$/.test(l.days.trim()) && Number(l.days) !== (attendedDays.get(l.personId) ?? 0)
                              ? <span className="font-semibold text-(--ap-warn)">Attendance shows {attendedDays.get(l.personId) ?? 0} days. <button type="button" onClick={() => patchLine(l.key, { days: String(attendedDays.get(l.personId) ?? 0), autoDays: String(attendedDays.get(l.personId) ?? 0) })} className="font-bold text-(--ap-violet)">Use {attendedDays.get(l.personId) ?? 0}</button></span>
                              : <span className="text-(--ap-ok)">From attendance</span>
                          ) : monthParts(month) && attended?.key === `${clientId}|${outletId}|${month}` ? <span className="text-(--ap-muted)">No attendance this month</span> : null}
                          {pre && !pre.items.find((x) => x.personId === l.personId)?.salaryKobo && !period ? <span className="text-(--ap-muted)">Salary not set on the staff record</span> : null}
                          {l.ledger.map((e) => (
                            <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-(--ap-line-2) py-0.5 pr-1 pl-2.5">
                              <b className={e.kind === "allowance" ? "text-(--ap-ok)" : "text-(--ap-rose)"}>{e.kind === "allowance" ? "+" : "−"}{formatNaira(e.amountKobo / 100)}</b>
                              <span className="text-(--ap-ink-2)">{e.reason}</span>
                              <button type="button" onClick={() => patchLine(l.key, { ledger: l.ledger.filter((x) => x.id !== e.id) })} aria-label={`Leave ${e.reason} for a later pay period`} title="Leave for a later pay period" className="inline-flex size-6 items-center justify-center rounded-full text-(--ap-muted) hover:bg-(--ap-line)"><X className="size-3" aria-hidden="true" /></button>
                            </span>
                          ))}
                          {l.deds.length < 10 ? <button type="button" onClick={() => patchLine(l.key, { deds: [...l.deds, newDed()] })} className="inline-flex items-center gap-1 font-bold text-(--ap-violet)"><Plus className="size-3.5" aria-hidden="true" /> Add deduction</button> : null}
                        </div>
                        {l.deds.map((d) => (
                          <div key={d.key} className="mt-2 grid max-w-[520px] grid-cols-[minmax(0,1fr)_150px_32px] items-center gap-2">
                            <input className="ap-input h-9! text-[13.5px]" aria-label={`Deduction reason for ${l.name}`} placeholder="Deduction reason, e.g. Damaged glassware" maxLength={80} value={d.reason} onChange={(e) => patchLine(l.key, { deds: l.deds.map((x) => (x.key === d.key ? { ...x, reason: e.target.value } : x)) })} />
                            <MoneyInput compact label={`Deduction amount for ${l.name}`} invalid={tried && !(parseMoney(d.amount, MONEY) ?? 0)} value={d.amount} onChange={(v) => patchLine(l.key, { deds: l.deds.map((x) => (x.key === d.key ? { ...x, amount: v } : x)) })} />
                            <button type="button" onClick={() => patchLine(l.key, { deds: l.deds.filter((x) => x.key !== d.key) })} aria-label={`Remove this deduction for ${l.name}`} className="inline-flex size-8 items-center justify-center rounded-lg text-(--ap-muted) hover:bg-(--ap-line-2)"><X className="size-4" aria-hidden="true" /></button>
                          </div>
                        ))}
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
          {addable.length ? (
            <div className="mt-3 w-[260px]">
              <SelectMenu label="Add staff" value="" placeholder="Add staff" icon={<Plus className="size-4 text-(--ap-violet)" aria-hidden="true" />} onChange={(v) => { const o = addable.find((x) => x.personId === v); if (o) setLines((ls) => [...ls, fillDays(pre ? applyPrefill([draftFrom(o)], pre, null) : [draftFrom(o)], attendedDays)[0]]); }} options={addable.map((o) => ({ value: o.personId, label: o.role ? `${o.name} · ${o.role}` : o.name }))} />
            </div>
          ) : null}
        </div>
      )}

      <div className="flex items-start gap-6">
      <div className="min-w-0 flex-1">
        <label htmlFor={`${uid}-nn`} className={MODAL_LABEL}>Note for the client <span className="font-normal text-(--ap-muted)">(optional)</span></label>
        <textarea id={`${uid}-nn`} className="ap-input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="E.g. includes the New Year overtime" />
      </div>
      <div className="flex w-[340px] shrink-0 flex-col text-[14.5px]">
        <div className="flex items-center justify-between py-2.5"><span className="text-(--ap-muted)">Salaries</span><b className="tabular-nums">{formatNaira(sumKobo(salaries.map((a) => a ?? 0)))}</b></div>
        <div className="flex items-center justify-between border-t border-(--ap-line-2) py-2.5"><span className="text-(--ap-muted)">Allowances</span><b className="text-(--ap-ok) tabular-nums">+{formatNaira(sumKobo([grossPay, -sumKobo(salaries.map((a) => a ?? 0))]))}</b></div>
        <div className="flex items-center justify-between border-t border-(--ap-line-2) py-2.5"><span className="text-(--ap-muted)">Deductions</span><b className="text-(--ap-rose) tabular-nums">−{formatNaira(deductionsTotal)}</b></div>
        <div className="flex items-center justify-between border-t border-(--ap-line-2) py-2.5"><span className="text-(--ap-muted)">Staff pay</span><b className="tabular-nums">{formatNaira(staffPay)}</b></div>
        <div className="flex items-center justify-between border-t border-(--ap-line-2) py-2.5"><span className="text-(--ap-muted)">Beeliv fee{pctValue && fixedFee === null ? ` (${percentText(pctValue)})` : ""}</span><b className="tabular-nums">{formatNaira(feeValue ?? 0)}</b></div>
        <div className="flex items-center justify-between border-t border-(--ap-line-2) py-2.5"><span className="font-extrabold">Client pays</span><b className="text-[18px] tabular-nums" aria-live="polite">{formatNaira(total)}</b></div>
      </div>
      </div>
      {partErrors}
    </PayPeriodModal>
  );
}

const MODAL_LABEL = "mb-[7px] block text-[14.5px] font-bold text-(--ap-ink-2)";
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-01", "2026-12-31" -> "1 – 31 Dec 2026". */
function periodText(start: string, end: string) {
  const [y, m, d1] = start.split("-").map(Number);
  const d2 = Number(end.slice(8, 10));
  return `${d1} – ${d2} ${SHORT_MONTHS[m - 1]} ${y}`;
}

/** The centred desktop pop-up of DK_NewPayPeriod (860px, serif title + subtitle, X at the top, actions at the end). */
function PayPeriodModal({ title, subtitle, busy, onClose, footer, children }: { title: string; subtitle: string; busy: boolean; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  const isClient = useIsClient();
  const titleId = useId();
  const dialogRef = useDialogFocus<HTMLDivElement>(busy ? undefined : onClose);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  if (!isClient) return null;
  return createPortal(
    <div className={`${ADMIN_THEME} fixed inset-0 z-[130] flex items-center justify-center p-6`} style={{ background: "rgba(31,26,32,.45)" }} onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[94dvh] w-[860px] max-w-full flex-col gap-4 overflow-y-auto rounded-[24px] bg-(--ap-surface) px-7 py-[26px] text-(--ap-ink) shadow-[0_30px_60px_-20px_rgba(31,10,30,.45)] outline-none">
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            <h2 id={titleId} className="ap-serif m-0 text-[22px] leading-tight font-semibold">{title}</h2>
            {subtitle ? <span className="block truncate text-[13.5px] text-(--ap-muted)">{subtitle}</span> : null}
          </span>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--ap-line-2) text-(--ap-ink) disabled:opacity-40">
            <X className="size-[18px]" aria-hidden="true" />
          </button>
        </div>
        {children}
        <div className="flex justify-end gap-2.5 pt-1">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

const dueText = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep");

/* ======================================================================
 * Details
 * ====================================================================== */

export function PayrollDetailsSheet({ p, canManage, canRemind, onClose, onEdit, onChanged, onRemoved, fullHref }: { p: PayrollPeriod; canManage: boolean; canRemind: boolean; onClose: () => void; onEdit: () => void; onChanged: (p: PayrollPeriod) => void; onRemoved?: (id: string) => void; fullHref?: string }) {
  const [sel, setSel] = useState(p.status === "due" || p.status === "paid" ? p.status : "");
  const [seenRevision, setSeenRevision] = useState(p.revision);
  if (seenRevision !== p.revision) {
    setSeenRevision(p.revision);
    setSel(p.status === "due" || p.status === "paid" ? p.status : "");
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = bucketOf(p);
  const remindable = canRemind && (p.status === "due" || p.status === "reported");
  // Cancelled periods are closed: no edit, no status change, no reminder (payroll-account-cancel.sql).
  const closed = p.status === "cancelled";
  // Paid is final (lead 2026-12-13, fraud protection for both sides): no status change, no edit; the button reads "Saved".
  const paidFinal = p.status === "paid";
  const manageable = canManage && !closed && !paidFinal;
  const statusOptions = p.status === "draft" ? [{ value: "due", label: "Due (send to client)" }] : [{ value: "due", label: "Due" }, { value: "paid", label: "Paid" }];

  async function saveStatus() {
    if (sel !== "due" && sel !== "paid") return;
    const ok = await confirmAction(
      sel === "paid"
        ? { tone: "neutral", title: `Confirm ${formatNaira(p.total)} as paid?`, description: `${p.clientName} · ${p.label}.`, points: ["The client sees it as paid.", "Your name and the time go in the history."], confirmLabel: "Confirm paid" }
        : p.status === "draft"
          ? { tone: "neutral", title: `Send ${formatNaira(p.total)} to ${p.clientName}?`, description: `${p.label}, due ${dueText(p.dueDate)}.`, points: ["The client sees the amount, the due date and the full breakdown."], confirmLabel: "Send to client" }
          : { tone: "caution", title: "Move this back to due?", description: `${p.clientName} · ${p.label}.`, points: ["The client sees it as due again.", "Your name and the time go in the history."], confirmLabel: "Move to due" },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const item = await setPayrollStatus(p, sel);
      toast.add({ title: sel === "paid" ? "Payment confirmed" : p.status === "draft" ? "Sent to the client" : "Moved back to due", type: "success" });
      onChanged(item);
    } catch (e) {
      setError(explainCaught(e, "The status could not be changed. Nothing was changed."));
    } finally {
      setBusy(false);
    }
  }

  async function remind() {
    setBusy(true);
    setError(null);
    try {
      const item = await remindPayroll(p.id);
      toast.add({ title: "Reminder sent", description: `${p.clientName} sees it in their app.`, type: "success" });
      onChanged(item);
    } catch (e) {
      setError(explainCaught(e, "The reminder could not be sent. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  /** Draft: delete outright. Due / reported: cancel with a required reason (it leaves the client's list). Paid: neither. */
  async function remove() {
    const draft = p.status === "draft";
    let reason = "";
    const ok = await confirmAction(
      draft
        ? { tone: "danger", title: "Delete this draft?", description: `${p.clientName} · ${p.label}.`, points: ["The client never saw it.", "It is removed for good."], confirmLabel: "Delete draft" }
        : {
            tone: "danger",
            title: "Cancel this payroll?",
            description: `${p.clientName} · ${p.label} · ${formatNaira(p.total)}.`,
            points: ["It disappears from the client's payroll.", "It stays here as Cancelled, with your reason, your name and the time."],
            confirmLabel: "Cancel payroll",
            cancelLabel: "Keep it",
            input: { label: "Reason", placeholder: "Why is this payroll being cancelled?", min: 3, max: 300, onChange: (v) => (reason = v) },
          },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await removePayroll(p, draft ? null : reason.trim());
      if (r.deleted) {
        toast.add({ title: "Draft deleted", description: `${p.clientName} · ${p.label}`, type: "success" });
        onRemoved?.(p.id);
      } else {
        toast.add({ title: "Payroll cancelled", description: `${p.clientName} no longer sees it.`, type: "success" });
        onChanged(r.item);
      }
    } catch (e) {
      setError(explainCaught(e, draft ? "The draft could not be deleted. Nothing was changed." : "The payroll could not be cancelled. Nothing was changed."));
    } finally {
      setBusy(false);
    }
  }
  const removable = manageable && (p.status === "draft" || p.status === "due" || p.status === "reported");

  const actions = closed ? undefined :
    remindable || canManage ? (
      <>
        {remindable ? (
          <button type="button" disabled={busy} onClick={remind} className="ap-btn ap-btn-s h-12 flex-1 text-[15px] font-semibold">
            Send reminder
          </button>
        ) : null}
        {canManage && !paidFinal ? (
          <button type="button" disabled={busy || !sel || sel === p.status} onClick={saveStatus} className="ap-btn ap-btn-p h-12 flex-1 text-[15px] font-semibold text-white!">
            {busy ? "Working..." : "Save status"}
          </button>
        ) : canManage ? (
          <button type="button" disabled aria-disabled="true" className="ap-btn ap-btn-s h-12 flex-1 cursor-not-allowed text-[15px] font-semibold text-(--ap-ok)! opacity-100!">
            <Check className="size-4" aria-hidden="true" /> Saved
          </button>
        ) : null}
      </>
    ) : undefined;
  // "View full details" (same as Attendance): the full page with every staff line and bank account. Desktop and
  // tablet only, so the phone sheet is unchanged. Primary when it is the only button, quiet next to the actions.
  const full = fullHref ? (
    <Link href={fullHref} className={`ap-btn ${actions ? "ap-btn-s" : "ap-btn-p text-white!"} h-12 w-full justify-center text-[15px] font-semibold max-[767px]:hidden`}>
      View full details
    </Link>
  ) : null;
  const footer = actions && full ? (
    <div className="flex w-full flex-col gap-2.5">
      <div className="flex gap-2.5">{actions}</div>
      {full}
    </div>
  ) : (actions ?? full ?? undefined);

  return (
    <Drawer title="Payroll details" onClose={onClose} busy={busy} footer={footer}>
      <div className="flex items-center gap-3">
        <ClientAvatar name={p.clientName} size={40} />
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-[16px]">{p.clientName}</b>
          <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">
            {p.label} · {p.outletName ?? "All outlets"} · {p.staffCount} staff
          </span>
        </div>
        {manageable && p.status !== "paid" ? (
          <button type="button" disabled={busy} onClick={onEdit} className="ap-btn ap-btn-s ap-btn-sm shrink-0">
            <Pencil className="size-4" aria-hidden="true" /> Edit
          </button>
        ) : null}
      </div>

      <div className="mt-4 rounded-[18px] bg-(--ap-tint-soft) p-4">
        <PayrollChip p={p} />
        <div className="mt-1.5 text-[34px] leading-tight font-extrabold tracking-tight tabular-nums">{formatNaira(p.total)}</div>
        <div className={`text-[13px] ${b === "overdue" ? "font-semibold text-(--ap-rose)" : "text-(--ap-muted)"}`}>{dueLine(p)}</div>
        <div className="mt-1 text-[12px] text-(--ap-faint)">{p.reference}</div>
      </div>

      <div className="mt-5">
        <div className={SECTION_LABEL}>Breakdown</div>
        {p.lines.length === 0 ? <p className="m-0 text-[14px] text-(--ap-muted)">No staff lines.</p> : null}
        <ul className="m-0 flex list-none flex-col p-0">
          {p.lines.map((l) => (
            <li key={l.id || l.personId} className="flex items-start justify-between gap-3 border-t border-(--ap-line-2) py-2 text-[14px] first:border-t-0">
              <div className="min-w-0 leading-tight">
                <span className="block truncate">{l.name}</span>
                <span className="block truncate text-[12.5px] text-(--ap-muted)">
                  {[l.role, l.days !== null ? `${l.days} ${l.days === 1 ? "day" : "days"} worked` : ""].filter(Boolean).join(" · ") || "Role not set"}
                </span>
              </div>
              <div className="shrink-0 text-right leading-tight">
                <b className="block tabular-nums">{formatNaira(l.net)}</b>
                {l.deductions.map((d, j) => (
                  <span key={j} className="block text-[12px] text-(--ap-muted)">−{formatNaira(d.amount)} {d.reason}</span>
                ))}
              </div>
            </li>
          ))}
          <li className="flex justify-between border-t border-(--ap-line-2) py-2 text-[14px]">
            <span>Staff pay</span>
            <span className="tabular-nums">{formatNaira(p.staffPay)}</span>
          </li>
          <li className="flex justify-between py-2 text-[14px]">
            <span>Beeliv service fee</span>
            <span className="tabular-nums">{formatNaira(p.fee)}</span>
          </li>
          <li className="flex justify-between border-t-2 border-(--ap-line) py-2 text-[16px]">
            <b>Total to pay</b>
            <b className="tabular-nums">{formatNaira(p.total)}</b>
          </li>
        </ul>
        {p.note ? <p className="mt-2 rounded-xl bg-(--ap-line-2) px-3 py-2 text-[13.5px] text-(--ap-ink-2)">{p.note}</p> : null}
      </div>

      {closed ? (
        <div className="mt-5 rounded-xl bg-(--ap-line-2) px-3 py-2.5 text-[13.5px] text-(--ap-ink-2)">
          <b className="block text-(--ap-ink)">Cancelled{p.cancelledAt ? ` on ${stampAt(p.cancelledAt)}` : ""}</b>
          {p.cancelReason ? <span className="block">{p.cancelReason}</span> : null}
        </div>
      ) : null}

      {canManage && paidFinal ? (
        <p className="mt-5 flex items-start gap-2 rounded-xl bg-(--ap-ok-bg) px-3 py-2.5 text-[13.5px] text-(--ap-ink-2)">
          <Check className="mt-0.5 size-4 shrink-0 text-(--ap-ok)" aria-hidden="true" />
          <span>Paid and locked. A paid pay period can&apos;t be moved back to due or edited, so neither side can change it after payment.</span>
        </p>
      ) : null}
      {manageable ? (
        <div className="mt-5">
          <div className={SECTION_LABEL}>Change status</div>
          <SelectMenu label="Change status" value={sel} placeholder={p.status === "reported" ? "Choose: confirm paid or move back to due" : "Choose a status"} onChange={setSel} options={statusOptions} />
          <p className="mt-1.5 text-[12.5px] text-(--ap-muted)">Due · Paid. &quot;Payment reported&quot; is set by the client; overdue is set automatically.</p>
        </div>
      ) : null}

      {removable ? (
        <button type="button" disabled={busy} onClick={remove} className="mt-4 inline-flex min-h-10 items-center text-[14px] font-bold text-(--ap-rose) hover:underline disabled:opacity-60">
          {p.status === "draft" ? "Delete draft" : "Cancel this payroll"}
        </button>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">
          {error}
        </p>
      ) : null}

      <div className="mt-5">
        <div className={SECTION_LABEL}>History</div>
        {p.history.length === 0 ? (
          <p className="m-0 text-[14px] text-(--ap-muted)">Nothing yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {p.history.map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex gap-2.5 border-t border-(--ap-line-2) py-2.5 text-[13.5px] first:border-t-0">
                <span className={`mt-1 size-2.5 shrink-0 rounded-full ${h.action === "paid" ? "bg-(--ap-ok)" : h.action === "reported" ? "bg-(--ap-warn)" : h.action === "cancelled" ? "bg-(--ap-muted)" : "bg-(--ap-violet)"}`} aria-hidden="true" />
                <div className="min-w-0">
                  <b>{HISTORY_LABEL[h.action] ?? "Updated"}</b>
                  {h.note ? <div className="text-(--ap-ink-2)">{h.note}</div> : null}
                  <div className="text-(--ap-muted)">
                    {h.by || "Beeliv team"} · {stampAt(h.at)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Drawer>
  );
}
