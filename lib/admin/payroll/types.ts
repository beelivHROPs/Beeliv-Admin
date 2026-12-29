/**
 * Admin Payroll (docs/contracts/payroll.sql): types, the strict projection of the server's period json, and money
 * formatting. Pure (no React, no fetch, relative imports only) so the server route and the browser share it.
 */
export type PayrollStatus = "draft" | "due" | "reported" | "paid" | "cancelled";
export type PayrollShownStatus = PayrollStatus | "overdue";
/** The one bucket a period belongs to for the Quick chips and stat cards (disjoint). */
export type PayrollBucket = "draft" | "due" | "overdue" | "reported" | "paid" | "cancelled";

export interface PayrollLine {
  id: string;
  personId: string;
  placementId: string | null;
  name: string;
  role: string;
  days: number | null;
  /** Pay before deductions (salary + allowances). */
  amount: number;
  /** Monthly salary part of `amount` (payroll_ledger_3); the whole amount on older periods. */
  salary: number;
  /** Allowances from the staff ledger that this period took in. */
  allowances: PayrollDeduction[];
  /** Deductions HR typed in (lead / Head of Operations 2026-12-19). */
  deductions: PayrollDeduction[];
  /** amount - deductions. */
  net: number;
}
export type PayrollDeduction = { reason: string; amount: number };
/** "Beeliv service fee (10%)"; the % only when the period has one. */
export const feeLabel = (p: { feePercent: number | null }): string => (p.feePercent === null ? "Beeliv service fee" : `Beeliv service fee (${Number(p.feePercent.toFixed(2))}%)`);
export interface PayrollEvent {
  action: string;
  at: string;
  note: string | null;
  by: string;
}
/** The Beeliv account clients pay into (payroll_settings), shown on every sent period. */
export interface PayrollPayTo {
  bankName: string;
  accountName: string;
  accountNumber: string;
  note: string | null;
}
/** The payment account as Admin sees it; `canEdit` only for the Head of Operations (payroll.settings). */
export interface PayrollSettings {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  note: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  canEdit: boolean;
}
export interface PayrollSettingsInput {
  bankName: string;
  accountName: string;
  accountNumber: string;
  note: string | null;
}
/** Result of payroll_admin_remove: a draft is deleted outright; a sent period comes back cancelled. */
export type PayrollRemoveResult = { deleted: true } | { deleted: false; item: PayrollPeriod };

export interface PayrollPeriod {
  id: string;
  reference: string;
  clientId: string;
  clientName: string;
  outletId: string | null;
  outletName: string | null;
  label: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  status: PayrollStatus;
  shownStatus: PayrollShownStatus;
  daysLate: number;
  fee: number;
  /** The Beeliv fee % this period used; null on older periods (typed naira fee). */
  feePercent: number | null;
  note: string | null;
  revision: number;
  staffPay: number;
  total: number;
  staffCount: number;
  sentAt: string | null;
  reportedAt: string | null;
  paidAt: string | null;
  lastReminderAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  payTo: PayrollPayTo | null;
  lines: PayrollLine[];
  history: PayrollEvent[];
}
export interface PayrollList {
  canManage: boolean;
  canRemind: boolean;
  items: PayrollPeriod[];
}
export interface PayrollStaffOption {
  personId: string;
  placementId: string | null;
  name: string;
  role: string;
  outletId: string | null;
}
export interface PersonPayrollRow {
  periodId: string;
  label: string;
  clientName: string;
  dueDate: string;
  days: number | null;
  amount: number;
  status: PayrollStatus;
  shownStatus: PayrollShownStatus;
}
/**
 * A staff member's bank account as the payroll detail page shows it: bank, account name and ONLY the last digits of the
 * account number. Shown in full to Admin (lead 2026-12-13).
 * PROTOTYPE ONLY for now: docs/contracts/payroll.sql has no staff bank fields, so live has no source (see live.ts).
 */
export interface PayrollBankDetail {
  personId: string;
  bankName: string;
  accountName: string;
  /** Full account number. Lead 2026-12-13: Admin sees account details in full; only NIN is sensitive. */
  accountNumber: string;
}
/** What the browser sends to save a period (validated again on the server). */
export interface PayrollSaveInput {
  id: string | null;
  expectedRevision: number | null;
  clientId: string;
  outletId: string | null;
  label: string;
  start: string;
  end: string;
  due: string;
  fee: number;
  note: string | null;
  lines: { personId: string; days: number | null; amount: number; deductions: PayrollDeduction[] }[];
  send: boolean;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const intOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isSafeInteger(Number(v)) ? Number(v) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const STATUSES: readonly PayrollStatus[] = ["draft", "due", "reported", "paid", "cancelled"];
const statusOf = (v: unknown): PayrollStatus | null => STATUSES.find((s) => s === v) ?? null;
const shownOf = (v: unknown, fallback: PayrollStatus): PayrollShownStatus => (v === "overdue" ? "overdue" : (statusOf(v) ?? fallback));

function line(raw: unknown): PayrollLine | null {
  const l = rec(raw);
  if (!l || !str(l.personId)) return null;
  const deductions = arr(l.deductions).flatMap((x) => { const d = rec(x); return d && str(d.reason) && num(d.amount) > 0 ? [{ reason: str(d.reason), amount: num(d.amount) }] : []; });
  const amount = num(l.amount);
  const net = typeof l.net === "number" || typeof l.net === "string" ? num(l.net) : Math.round((amount - deductions.reduce((n, d) => n + d.amount, 0)) * 100) / 100;
  // Kobo breakdown from payroll_ledger_3 (salary + allowance lines); older periods: the whole amount is salary.
  const allowances = arr(l.allowances).flatMap((x) => { const a = rec(x); return a && str(a.reason) && num(a.amountKobo) > 0 ? [{ reason: str(a.reason), amount: num(a.amountKobo) / 100 }] : []; });
  const salary = l.salaryKobo !== undefined ? num(l.salaryKobo) / 100 : amount;
  return { id: str(l.id), personId: str(l.personId), placementId: strOrNull(l.placementId), name: str(l.name), role: str(l.role), days: intOrNull(l.days), amount, salary, allowances, deductions, net };
}
function event(raw: unknown): PayrollEvent | null {
  const e = rec(raw);
  if (!e || !str(e.action) || !str(e.at)) return null;
  return { action: str(e.action), at: str(e.at), note: strOrNull(e.note), by: str(e.by) };
}

function payTo(raw: unknown): PayrollPayTo | null {
  const t = rec(raw);
  if (!t || !str(t.accountNumber)) return null;
  return { bankName: str(t.bankName), accountName: str(t.accountName), accountNumber: str(t.accountNumber), note: strOrNull(t.note) };
}

/** The payroll_admin_settings reply -> PayrollSettings (whitelisted). */
export function projectSettings(raw: unknown): PayrollSettings {
  const s = rec(raw) ?? {};
  return {
    bankName: strOrNull(s.bankName), accountName: strOrNull(s.accountName), accountNumber: strOrNull(s.accountNumber), note: strOrNull(s.note),
    updatedAt: strOrNull(s.updatedAt), updatedBy: strOrNull(s.updatedBy), canEdit: s.canEdit === true,
  };
}

/** One server period -> the whitelisted shape the screens use; null when malformed. */
export function projectPeriod(raw: unknown): PayrollPeriod | null {
  const p = rec(raw);
  const status = p ? statusOf(p.status) : null;
  if (!p || !status || !str(p.id) || !str(p.clientId)) return null;
  return {
    id: str(p.id), reference: str(p.reference), clientId: str(p.clientId), clientName: str(p.clientName),
    outletId: strOrNull(p.outletId), outletName: strOrNull(p.outletName), label: str(p.label),
    periodStart: str(p.periodStart), periodEnd: str(p.periodEnd), dueDate: str(p.dueDate),
    status, shownStatus: shownOf(p.shownStatus, status), daysLate: Math.max(0, Math.trunc(num(p.daysLate))),
    fee: num(p.fee), feePercent: p.feePercent === null || p.feePercent === undefined || p.feePercent === "" ? null : num(p.feePercent), note: strOrNull(p.note), revision: Number.isSafeInteger(p.revision) ? (p.revision as number) : 1,
    staffPay: num(p.staffPay), total: num(p.total), staffCount: Math.max(0, Math.trunc(num(p.staffCount))),
    sentAt: strOrNull(p.sentAt), reportedAt: strOrNull(p.reportedAt), paidAt: strOrNull(p.paidAt), lastReminderAt: strOrNull(p.lastReminderAt),
    cancelledAt: strOrNull(p.cancelledAt), cancelReason: strOrNull(p.cancelReason), payTo: payTo(p.payTo),
    lines: arr(p.lines).map(line).filter((x): x is PayrollLine => !!x),
    history: arr(p.history).map(event).filter((x): x is PayrollEvent => !!x),
  };
}
export const projectPeriods = (v: unknown): PayrollPeriod[] => arr(v).map(projectPeriod).filter((x): x is PayrollPeriod => !!x);

export function projectStaffOptions(v: unknown): PayrollStaffOption[] {
  return arr(v)
    .map((raw): PayrollStaffOption | null => {
      const s = rec(raw);
      if (!s || !str(s.personId)) return null;
      return { personId: str(s.personId), placementId: strOrNull(s.placementId), name: str(s.name), role: str(s.role), outletId: strOrNull(s.outletId) };
    })
    .filter((x): x is PayrollStaffOption => !!x);
}

export function projectPersonRows(v: unknown): PersonPayrollRow[] {
  return arr(v)
    .map((raw): PersonPayrollRow | null => {
      const r = rec(raw);
      const status = r ? statusOf(r.status) : null;
      if (!r || !status || !str(r.periodId)) return null;
      return { periodId: str(r.periodId), label: str(r.label), clientName: str(r.clientName), dueDate: str(r.dueDate), days: intOrNull(r.days), amount: num(r.amount), status, shownStatus: shownOf(r.shownStatus, status) };
    })
    .filter((x): x is PersonPayrollRow => !!x);
}

/** Disjoint bucket: a due period past its date is overdue; a reported one stays "reported" (it needs confirming). */
export function bucketOf(p: { status: PayrollStatus; shownStatus: PayrollShownStatus }): PayrollBucket {
  if (p.status === "due" && p.shownStatus === "overdue") return "overdue";
  return p.status;
}

const NGN0 = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const NGN2 = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "₦1,450,000", or "₦1,450,000.50" when there is kobo. */
export function formatNaira(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  return Math.round(v * 100) % 100 === 0 ? NGN0.format(Math.round(v)) : NGN2.format(v);
}
/** Money rounded to kobo, avoiding float drift when adding lines up. */
export const sumKobo = (values: number[]): number => values.reduce((t, v) => t + Math.round((Number.isFinite(v) ? v : 0) * 100), 0) / 100;
