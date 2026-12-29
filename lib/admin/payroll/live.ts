"use client";

/**
 * Admin Payroll, browser side: POST /api/admin/payroll/<action> (lib/server/payroll/admin.ts) on live. In the local
 * prototype (teamAccessMode() !== "live", the same switch as lib/admin/workforce/service.ts) every call goes to the
 * in-memory SAMPLE source in ./mock.ts instead; live never reads sample data. Every failure becomes a plain-English
 * ExplainedError (lib/shared/error-messages.ts) with payroll-specific wording where the shared sentence would be vague.
 */
import { listAttendance } from "../workforce/service";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExplainedError, errorFromReply, networkError } from "@/lib/shared/error-messages";
import type { LoadStatus } from "@/lib/admin/types";
import { loadPlacementChoices as liveClientChoices, type PlacementChoice } from "@/lib/admin/org-records/live";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import * as mock from "./mock";
import {
  projectPeriod, projectPeriods, projectPersonRows, projectSettings, projectStaffOptions,
  type PayrollBankDetail, type PayrollList, type PayrollPeriod, type PayrollRemoveResult, type PayrollSaveInput, type PayrollSettings, type PayrollSettingsInput,
  type PayrollStaffOption, type PersonPayrollRow,
} from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);

const COMMON: Record<string, string> = {
  stale: "This pay period was changed by someone else a moment ago. Reload and try again.",
  not_found: "This pay period isn't available any more. Reload to see the latest.",
};
const BY_ACTION: Record<string, Record<string, string>> = {
  staff: { not_found: "This client isn't in the clients you look after any more. Reload and try again." },
  save: {
    invalid_request: "Some details aren't valid. Check the dates and amounts, and that every staff member works for this client.",
    invalid_transition: "This pay period has been paid, so it can no longer be edited.",
  },
  status: {
    invalid_request: "Add at least one staff line or a service fee before sending this to the client.",
    invalid_transition: "This pay period has already moved on, or it is paid (a paid period is final). Reload to see where it is now.",
  },
  remind: {
    invalid_transition: "Reminders can only be sent for pay periods that are due.",
    reminder_cooldown: "A reminder was sent less than an hour ago. You can send another one later.",
  },
  "settings-save": {
    invalid_request: "Check the details: bank and account name are needed, and the account number must be exactly 10 digits.",
    no_access: "Only the Head of Operations can change the payment account.",
  },
  remove: {
    invalid_request: "Give a reason of 3 to 300 characters for cancelling this payroll.",
    invalid_transition: "This pay period has been paid, so it can't be deleted or cancelled.",
  },
  ledger: { not_found: "This person isn't working for a client you look after." },
  "ledger-salary": { invalid_request: "Check the amount and the start date (it can be up to a year back or ahead).", not_found: "This person isn't working for a client you look after." },
  "ledger-add": { invalid_request: "Check the amount, the reason and the date (no more than a month ahead).", not_found: "This person isn't working for a client you look after." },
  "ledger-reverse": { invalid_transition: "This one is already in a sent pay period or reversed, so it can't be reversed.", not_found: "This entry isn't available any more. Reload to see the latest." },
  "fee-default": { invalid_request: "Enter a fee from 0 to 100%.", no_access: "Only the HR Manager and Head of Operations can change the fee." },
  "fee-client": { invalid_request: "Enter a fee from 0 to 100%.", no_access: "Only the HR Manager and Head of Operations can change the fee." },
  "save-ledger": {
    invalid_request: "Some details aren't valid. Check the dates, amounts and fee, and that every staff member works for this client. Reload if an allowance or deduction was just changed.",
    invalid_transition: "This pay period has been paid, so it can no longer be edited.",
  },
};

/** POST one payroll action; throws a plain-English ExplainedError on any refusal. */
export async function postPayroll(action: string, body: Rec): Promise<Rec> {
  return post(action, body);
}

async function post(action: string, body: Rec): Promise<Rec> {
  let res: Response;
  try {
    res = await fetch(`/api/admin/payroll/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw networkError();
  }
  const j = rec(await res.json().catch(() => null));
  if (j?.ok === true) return j;
  throw errorFromReply(j, undefined, { ...COMMON, ...BY_ACTION[action] });
}

const RESTRICTED = new Set(["no_access", "forbidden", "unauthenticated", "mfa_required"]);
export const isRestricted = (e: unknown) => e instanceof ExplainedError && RESTRICTED.has(e.code);

function item(j: Rec): PayrollPeriod {
  const p = projectPeriod(j.item);
  if (!p) throw new ExplainedError("unavailable");
  return p;
}

const sample = () => teamAccessMode() !== "live";
/** Prototype only: run the sample call and give its error the same payroll wording as the server's. */
async function viaMock<T>(action: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ExplainedError) throw new ExplainedError(e.code, { ...COMMON, ...BY_ACTION[action] }[e.code] ?? e.message);
    throw e;
  }
}

export async function listPayroll(): Promise<PayrollList> {
  if (sample()) return viaMock("list", mock.mockListPayroll);
  const j = await post("list", {});
  return { canManage: j.canManage === true, canRemind: j.canRemind === true, items: projectPeriods(j.items) };
}
/** The client picker for the New pay period sheet: org-records on live, the sample clients in the prototype. */
export async function loadPlacementChoices(): Promise<PlacementChoice[]> {
  return sample() ? mock.mockPayrollClientChoices() : liveClientChoices();
}
export type { PlacementChoice };
/**
 * Days each person checked in between two dates at this client (or one of its outlets), from attendance. For comparison
 * only, next to the days HR types. null = could not be read (never shown as 0).
 */
export async function attendanceDays(clientId: string, outletId: string | null, from: string, to: string): Promise<Map<string, number> | null> {
  try {
    const { rows } = await listAttendance({ search: "", tab: "all", from, to, clientId, outletId: outletId ?? "", pageSize: 100_000 });
    if (rows.length === 0) return null; // nothing was scheduled here that month: say nothing rather than "0 days"
    const days = new Map<string, Set<string>>();
    for (const r of rows) if (r.checkIn) days.set(r.staff.id, (days.get(r.staff.id) ?? new Set()).add(r.date));
    return new Map([...days].map(([id, d]) => [id, d.size]));
  } catch {
    return null;
  }
}

export async function payrollStaff(clientId: string, outletId: string | null): Promise<PayrollStaffOption[]> {
  if (sample()) return viaMock("staff", () => mock.mockPayrollStaff(clientId, outletId));
  return projectStaffOptions((await post("staff", { clientId, outletId })).items);
}
export async function savePayroll(input: PayrollSaveInput): Promise<PayrollPeriod> {
  if (sample()) return viaMock("save", () => mock.mockSavePayroll(input));
  return item(await post("save", { ...input }));
}
export async function setPayrollStatus(p: PayrollPeriod, status: "due" | "paid"): Promise<PayrollPeriod> {
  if (sample()) return viaMock("status", () => mock.mockSetPayrollStatus(p, status));
  return item(await post("status", { id: p.id, expectedRevision: p.revision, status }));
}
export async function remindPayroll(id: string): Promise<PayrollPeriod> {
  if (sample()) return viaMock("remind", () => mock.mockRemindPayroll(id));
  return item(await post("remind", { id }));
}
export async function personPayroll(personId: string): Promise<PersonPayrollRow[]> {
  if (sample()) return viaMock("person", () => mock.mockPersonPayroll(personId));
  return projectPersonRows((await post("person", { personId })).items);
}
/** The Beeliv payment account clients pay into (everyone with payroll.read sees it; canEdit = Head of Operations). */
export async function payrollSettings(): Promise<PayrollSettings> {
  if (sample()) return viaMock("settings", mock.mockPayrollSettings);
  return projectSettings(await post("settings", {}));
}
export async function savePayrollSettings(input: PayrollSettingsInput): Promise<PayrollSettings> {
  if (sample()) return viaMock("settings-save", () => mock.mockSavePayrollSettings(input));
  return projectSettings(await post("settings-save", { ...input }));
}
/** Delete a draft (gone for good) or cancel a sent period with a reason (kept, shown as Cancelled). */
export async function removePayroll(p: PayrollPeriod, reason: string | null): Promise<PayrollRemoveResult> {
  if (sample()) return viaMock("remove", () => mock.mockRemovePayroll(p, reason));
  const j = await post("remove", { id: p.id, expectedRevision: p.revision, reason });
  return j.deleted === true ? { deleted: true } : { deleted: false, item: item(j) };
}

/**
 * One pay period for the full detail page (/admin/clients/payroll/[id]). There is no single-period action in
 * payroll.sql, so this reads the same list the Payroll page reads and picks the period: null = not found or outside
 * the viewer's access. Prototype: the sample list (never on live).
 */
export async function getPayrollPeriod(id: string): Promise<{ period: PayrollPeriod; canManage: boolean; canRemind: boolean } | null> {
  const list = await listPayroll();
  const period = list.items.find((p) => p.id === id);
  return period ? { period, canManage: list.canManage, canRemind: list.canRemind } : null;
}


/**
 * Bank accounts (bank, account name, account number) of the staff on a pay period. Live: what each staff member saved in
 * Talent, opened on the Admin server (/api/admin/payroll-bank, same checks as the staff page). null when the server
 * cannot open them, so the page says the details are not available. Never sample data on live. Prototype: ./mock.ts.
 */
export async function payrollBankDetails(personIds: string[]): Promise<Map<string, PayrollBankDetail> | null> {
  if (sample()) {
    const rows = await mock.mockPayrollBankDetails(personIds);
    return new Map(rows.map((r) => [r.personId, r]));
  }
  if (personIds.length === 0) return new Map();
  try {
    const res = await fetch("/api/admin/payroll-bank", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify({ personIds }), signal: AbortSignal.timeout(30000) });
    const reply = (await res.json().catch(() => null)) as { ok?: unknown; items?: unknown } | null;
    if (!res.ok || reply?.ok !== true || !Array.isArray(reply.items)) return null;
    const map = new Map<string, PayrollBankDetail>();
    for (const raw of reply.items as Record<string, unknown>[]) {
      if (raw && typeof raw.personId === "string" && typeof raw.accountNumber === "string") {
        map.set(raw.personId, { personId: raw.personId, bankName: String(raw.bankName ?? ""), accountName: String(raw.accountName ?? ""), accountNumber: raw.accountNumber });
      }
    }
    return map;
  } catch {
    return null;
  }
}

/** `{ data, status, retry }` loader (same shape as the other Admin hooks). `enabled: false` never fetches. */
export function usePayrollLoad<T>(load: () => Promise<T>, deps: string, enabled = true): { data: T | null; status: LoadStatus; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; failed: "error" | "restricted" | null } | null>(null);
  const latest = useRef(load);
  const key = `${deps}:${attempt}`;
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    latest.current().then(
      (data) => !cancelled && setResult({ key, data, failed: null }),
      (e: unknown) => !cancelled && setResult({ key, data: null, failed: isRestricted(e) ? "restricted" : "error" }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  if (!result || result.key !== key) return { data: null, status: "loading", retry };
  if (result.failed) return { data: null, status: result.failed, retry };
  return { data: result.data, status: "ready", retry };
}
