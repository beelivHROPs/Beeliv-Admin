"use client";

/**
 * Staff pay ledger (Bright / lead 2026-12-29): each staff member's monthly salary (with history), allowances and
 * deductions recorded any time, Beeliv's fee (default + per client), and the new pay period pre-fill.
 * Money is whole KOBO (integers), never floats. Entries are never edited or deleted: a mistake is reversed, and an
 * entry in a sent pay period is locked to it.
 *
 * Live: /api/admin/payroll/{ledger,ledger-salary,ledger-add,ledger-reverse,fees,fee-default,fee-client,prefill,save-ledger}
 * (lib/server/payroll/admin.ts -> payroll_ledger_2). Local prototype (teamAccessMode() !== "live"): the FICTIONAL
 * in-memory sample store below. Live never reads sample data.
 */
import { useCallback, useEffect, useState } from "react";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { ExplainedError } from "@/lib/shared/error-messages";
import { isRestricted, postPayroll } from "./live";
import * as mock from "./mock";
import {
  projectFees, projectPrefill, projectStaffPay,
  type FeeSettings, type LedgerEntry, type LedgerKind, type Prefill, type SalaryEntry, type StaffPay,
} from "./ledger-types";
import { projectPeriod, type PayrollPeriod, type PayrollSaveInput } from "./types";

export type { FeeSettings, LedgerEntry, LedgerKind, Prefill, SalaryEntry, StaffPay } from "./ledger-types";
export { parsePercent, percentText } from "./ledger-types";

const sample = () => teamAccessMode() !== "live";

export const koboToNaira = (k: number) => k / 100;
/** "150,000.50" -> 15000050 kobo, or null. */
export function nairaToKobo(v: string): number | null {
  const t = v.replace(/[,\s₦]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return Number(w) * 100 + Number((f + "00").slice(0, 2));
}
/** Fee in kobo: percent of staff pay (after deductions), rounded to the nearest kobo. */
export const feeKobo = (staffPayKobo: number, percent: number) => Math.round((staffPayKobo * Math.round(percent * 100)) / 10_000);

/* ------------------------------------------------ sample store (prototype only) ------------------------------------------------ */
const store = new Map<string, StaffPay>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const now = () => new Date().toISOString();
let seq = 0;
const nid = (p: string) => `${p}-${Date.now().toString(36)}-${++seq}`;
const ME = "Ifeoma Sample";
const blank = { periodId: null, periodLabel: "", reversedBy: "", reversedReason: "" };

function seed(): StaffPay {
  return {
    canRecord: true,
    salary: { id: "sal-2", monthlyKobo: 18_000_000, from: "2026-12-01", setBy: "Ifeoma Sample", at: "2026-11-28T10:00:00Z", note: "Pay review", source: "manual" },
    history: [
      { id: "sal-2", monthlyKobo: 18_000_000, from: "2026-12-01", setBy: "Ifeoma Sample", at: "2026-11-28T10:00:00Z", note: "Pay review", source: "manual" },
      { id: "sal-1", monthlyKobo: 15_000_000, from: "2026-09-01", setBy: "Godson Sample", at: "2026-08-25T09:00:00Z", note: "Set from the accepted offer", source: "offer" },
    ],
    entries: [
      { id: nid("led"), kind: "allowance", amountKobo: 1_000_000, reason: "Transport allowance", date: "2026-12-20", recordedBy: "Ifeoma Sample", at: "2026-12-20T12:00:00Z", status: "pending", ...blank },
      { id: nid("led"), kind: "deduction", amountKobo: 500_000, reason: "Lateness (3 days)", date: "2026-12-18", recordedBy: "Ifeoma Sample", at: "2026-12-18T15:00:00Z", status: "pending", ...blank },
      { id: nid("led"), kind: "deduction", amountKobo: 250_000, reason: "Uniform replacement", date: "2026-11-12", recordedBy: "Funke Sample", at: "2026-11-12T09:30:00Z", status: "applied", ...blank, periodLabel: "November 2026" },
      { id: nid("led"), kind: "allowance", amountKobo: 300_000, reason: "Overtime, weekend event", date: "2026-11-02", recordedBy: "Funke Sample", at: "2026-11-02T18:00:00Z", status: "reversed", ...blank, reversedBy: "Funke Sample", reversedReason: "Typed twice" },
    ],
  };
}
const get = (staffId: string) => {
  let s = store.get(staffId);
  if (!s) store.set(staffId, (s = seed()));
  return s;
};
const sampleFees: { defaultFee: number | null; clients: Map<string, number> } = { defaultFee: null, clients: new Map() };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------ staff pay ------------------------------------------------ */
export async function loadStaffPay(staffId: string): Promise<StaffPay> {
  if (sample()) return (await wait(250), get(staffId));
  return projectStaffPay(await postPayroll("ledger", { personId: staffId }));
}
export async function setSalary(staffId: string, monthlyKobo: number, from: string, note: string): Promise<StaffPay> {
  if (!sample()) return projectStaffPay(await postPayroll("ledger-salary", { personId: staffId, monthlyKobo, from, note: note.trim() || null }));
  const s = get(staffId);
  const e: SalaryEntry = { id: nid("sal"), monthlyKobo, from, setBy: ME, at: now(), note: note.trim(), source: "manual" };
  const history = [e, ...s.history].sort((a, b) => b.from.localeCompare(a.from));
  const today = now().slice(0, 10);
  store.set(staffId, { ...s, history, salary: history.find((h) => h.from <= today) ?? history[0] });
  changed();
  return get(staffId);
}
export async function addEntry(staffId: string, kind: LedgerKind, amountKobo: number, reason: string, date: string): Promise<StaffPay> {
  if (!sample()) return projectStaffPay(await postPayroll("ledger-add", { personId: staffId, kind, amountKobo, reason: reason.trim(), date }));
  const s = get(staffId);
  const e: LedgerEntry = { id: nid("led"), kind, amountKobo, reason: reason.trim(), date, recordedBy: ME, at: now(), status: "pending", ...blank };
  store.set(staffId, { ...s, entries: [e, ...s.entries] });
  changed();
  return get(staffId);
}
export async function reverseEntry(staffId: string, id: string, reason: string): Promise<StaffPay> {
  if (!sample()) return projectStaffPay(await postPayroll("ledger-reverse", { id, reason: reason.trim() }));
  const s = get(staffId);
  store.set(staffId, { ...s, entries: s.entries.map((e) => (e.id === id && e.status === "pending" ? { ...e, status: "reversed", periodId: null, reversedBy: ME, reversedReason: reason.trim() } : e)) });
  changed();
  return get(staffId);
}

export type StaffPayState = { data: StaffPay | null; status: "loading" | "ready" | "hidden" | "error"; retry: () => void; replace: (p: StaffPay) => void };
/**
 * One staff member's salary and ledger. "hidden" = no access or not placed at a client this person covers (the card
 * is simply not shown); "error" = could not be read (shown with Try again).
 */
export function useStaffPay(staffId: string): StaffPayState {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: StaffPay | null; status: StaffPayState["status"] } | null>(null);
  const key = `${staffId}:${attempt}`;
  useEffect(() => {
    let cancelled = false;
    const run = () =>
      loadStaffPay(staffId).then(
        (data) => !cancelled && setResult({ key, data, status: "ready" }),
        (e: unknown) => !cancelled && setResult({ key, data: null, status: isRestricted(e) || (e instanceof ExplainedError && e.code === "not_found") ? "hidden" : "error" }),
      );
    void run();
    if (sample()) listeners.add(run);
    return () => {
      cancelled = true;
      listeners.delete(run);
    };
  }, [key, staffId]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const replace = useCallback((data: StaffPay) => setResult({ key, data, status: "ready" }), [key]);
  if (!result || result.key !== key) return { data: null, status: "loading", retry, replace };
  return { data: result.data, status: result.status, retry, replace };
}

/** Pending totals for the next pay period: allowances, deductions, and salary + allowances - deductions. */
export function pendingTotals(p: StaffPay) {
  const pend = p.entries.filter((e) => e.status === "pending");
  const allow = pend.filter((e) => e.kind === "allowance").reduce((n, e) => n + e.amountKobo, 0);
  const ded = pend.filter((e) => e.kind === "deduction").reduce((n, e) => n + e.amountKobo, 0);
  return { allow, ded, net: (p.salary?.monthlyKobo ?? 0) + allow - ded };
}

/* ------------------------------------------------ fees ------------------------------------------------ */
async function sampleFeeView(): Promise<FeeSettings> {
  const clients = await mock.mockPayrollClientChoices();
  return {
    defaultFee: sampleFees.defaultFee, updatedBy: sampleFees.defaultFee === null ? "" : ME, updatedAt: "", canEdit: true,
    clients: clients.map((c) => ({ clientId: c.id, name: c.name, fee: sampleFees.clients.get(c.id) ?? null, setBy: "", setAt: "" })),
  };
}
export async function loadFees(): Promise<FeeSettings> {
  if (sample()) return sampleFeeView();
  return projectFees(await postPayroll("fees", {}));
}
export async function saveDefaultFee(percent: number): Promise<FeeSettings> {
  if (!sample()) return projectFees(await postPayroll("fee-default", { percent }));
  sampleFees.defaultFee = percent;
  return sampleFeeView();
}
/** null = the client goes back to Beeliv's fee. */
export async function saveClientFee(clientId: string, percent: number | null): Promise<FeeSettings> {
  if (!sample()) return projectFees(await postPayroll("fee-client", { clientId, percent }));
  if (percent === null) sampleFees.clients.delete(clientId);
  else sampleFees.clients.set(clientId, percent);
  return sampleFeeView();
}

/* ------------------------------------------------ new pay period ------------------------------------------------ */
/** Salaries as of the period end, pending entries (plus those already linked to `periodId`) and the starting fee %. */
export async function loadPrefill(clientId: string, outletId: string | null, end: string | null, periodId: string | null): Promise<Prefill> {
  if (!sample()) return projectPrefill(await postPayroll("prefill", { clientId, outletId, end, periodId }));
  const staff = await mock.mockPayrollStaff(clientId, outletId);
  const asof = end ?? now().slice(0, 10);
  const own = sampleFees.clients.get(clientId);
  return {
    feePercent: own ?? sampleFees.defaultFee ?? 10,
    feeSource: own !== undefined ? "client" : "default",
    items: staff.map((o) => {
      const p = get(o.personId);
      const salary = p.history.find((h) => h.from <= asof) ?? null;
      return { personId: o.personId, name: o.name, role: o.role, salaryKobo: salary?.monthlyKobo ?? null, entries: p.entries.filter((e) => e.status === "pending" && e.date <= asof && (e.periodId === null || e.periodId === periodId)) };
    }),
  };
}

/** Save a pay period with the fee % used and the ledger entries it takes (linked while a draft, locked once sent). */
export async function savePayrollWithLedger(input: PayrollSaveInput, feePercent: number | null, adjustments: string[]): Promise<PayrollPeriod> {
  if (!sample()) {
    const j = await postPayroll("save-ledger", { ...input, feePercent, adjustments });
    const p = projectPeriod(j.item);
    if (!p) throw new ExplainedError("unavailable");
    return p;
  }
  const p = await mock.mockSavePayroll(input, feePercent);
  const ids = new Set(adjustments);
  for (const [id, s] of store) {
    store.set(id, {
      ...s,
      entries: s.entries.map((e) => {
        if (e.status !== "pending") return e;
        if (ids.has(e.id)) return p.status === "draft" ? { ...e, periodId: p.id } : { ...e, status: "applied", periodId: p.id, periodLabel: p.label };
        return e.periodId === p.id ? { ...e, periodId: null } : e;
      }),
    });
  }
  changed();
  return p;
}
