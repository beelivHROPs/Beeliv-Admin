/**
 * Payroll ledger shapes shared by the server route (lib/server/payroll/admin.ts) and the browser (./ledger.ts).
 * Live source: docs/contracts payroll_ledger_2 (payroll_ledger_person, payroll_fee_settings, payroll_admin_prefill).
 * Money is whole KOBO (integers). Every projection drops anything malformed rather than guessing.
 */
export type SalaryEntry = { id: string; monthlyKobo: number; from: string; setBy: string; at: string; note: string; source: "offer" | "manual" };
export type LedgerKind = "allowance" | "deduction";
export type LedgerStatus = "pending" | "applied" | "reversed";
export type LedgerEntry = {
  id: string; kind: LedgerKind; amountKobo: number; reason: string; date: string; recordedBy: string; at: string;
  status: LedgerStatus; periodId: string | null; periodLabel: string; reversedBy: string; reversedReason: string;
};
export type StaffPay = { salary: SalaryEntry | null; history: SalaryEntry[]; entries: LedgerEntry[]; canRecord: boolean };

export type ClientFee = { clientId: string; name: string; fee: number | null; setBy: string; setAt: string };
export type FeeSettings = { defaultFee: number | null; updatedBy: string; updatedAt: string; canEdit: boolean; clients: ClientFee[] };

export type PrefillItem = { personId: string; name: string; role: string; salaryKobo: number | null; entries: LedgerEntry[] };
export type Prefill = { feePercent: number | null; feeSource: "client" | "default" | null; items: PrefillItem[] };

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const kobo = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);
const pct = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};

export function projectEntry(raw: unknown): LedgerEntry | null {
  const r = rec(raw);
  const amount = kobo(r?.amountKobo);
  if (!r || !str(r.id) || (r.kind !== "allowance" && r.kind !== "deduction") || amount === null) return null;
  const status = r.status === "applied" || r.status === "reversed" ? r.status : "pending";
  return {
    id: str(r.id), kind: r.kind, amountKobo: amount, reason: str(r.reason), date: str(r.date).slice(0, 10), recordedBy: str(r.recordedBy), at: str(r.at),
    status, periodId: str(r.periodId) || null, periodLabel: str(r.periodLabel), reversedBy: str(r.reversedBy), reversedReason: str(r.reverseReason ?? r.reversedReason),
  };
}
const entries = (v: unknown) => arr(v).map(projectEntry).filter((x): x is LedgerEntry => !!x);

function projectSalary(raw: unknown): SalaryEntry | null {
  const r = rec(raw);
  const amount = kobo(r?.monthlyKobo);
  if (!r || !str(r.id) || !amount) return null;
  return { id: str(r.id), monthlyKobo: amount, from: str(r.from).slice(0, 10), setBy: str(r.setBy), at: str(r.at), note: str(r.note), source: r.source === "offer" ? "offer" : "manual" };
}

/** The salary in force today is the newest one that has started; a future one still shows in the history. */
export function projectStaffPay(raw: unknown, today = new Date().toISOString().slice(0, 10)): StaffPay {
  const r = rec(raw) ?? {};
  // The database sends `salaries`; the server route passes on this projection, which calls it `history`. Read both.
  const history = arr(r.salaries ?? r.history).map(projectSalary).filter((x): x is SalaryEntry => !!x);
  return { salary: history.find((h) => h.from <= today) ?? history[0] ?? null, history, entries: entries(r.entries), canRecord: r.canRecord === true };
}

export function projectFees(raw: unknown): FeeSettings {
  const r = rec(raw) ?? {};
  return {
    defaultFee: pct(r.defaultFee), updatedBy: str(r.feeUpdatedBy ?? r.updatedBy), updatedAt: str(r.feeUpdatedAt ?? r.updatedAt), canEdit: r.canEdit === true,
    clients: arr(r.clients).map((c) => {
      const x = rec(c);
      return x && str(x.clientId) ? { clientId: str(x.clientId), name: str(x.name) || "Client", fee: pct(x.fee), setBy: str(x.setBy), setAt: str(x.setAt) } : null;
    }).filter((x): x is ClientFee => !!x),
  };
}

export function projectPrefill(raw: unknown): Prefill {
  const r = rec(raw) ?? {};
  return {
    feePercent: pct(r.feePercent),
    feeSource: r.feeSource === "client" || r.feeSource === "default" ? r.feeSource : null,
    items: arr(r.items).map((i) => {
      const x = rec(i);
      return x && str(x.personId) ? { personId: str(x.personId), name: str(x.name), role: str(x.role), salaryKobo: kobo(x.salaryKobo) || null, entries: entries(x.entries) } : null;
    }).filter((x): x is PrefillItem => !!x),
  };
}

/** "10" / "12.5" -> number 0..100 with at most 2 decimals, or null. */
export function parsePercent(v: string): number | null {
  const t = v.replace(/[%\s]/g, "");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n <= 100 ? n : null;
}
export const percentText = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(/0$/, "")}%`;
