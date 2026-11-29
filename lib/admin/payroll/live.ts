"use client";

/**
 * Admin Payroll, browser side: POST /api/admin/payroll/<action> (lib/server/payroll/admin.ts). Live only: there is no
 * sample adapter, so the preview never shows payroll figures. Every failure becomes a plain-English ExplainedError
 * (lib/shared/error-messages.ts) with payroll-specific wording where the shared sentence would be vague.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ExplainedError, errorFromReply, networkError } from "@/lib/shared/error-messages";
import type { LoadStatus } from "@/lib/admin/types";
import {
  projectPeriod, projectPeriods, projectPersonRows, projectStaffOptions,
  type PayrollList, type PayrollPeriod, type PayrollSaveInput, type PayrollStaffOption, type PersonPayrollRow,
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
    invalid_transition: "This pay period has already moved on. Reload to see where it is now.",
  },
  remind: {
    invalid_transition: "Reminders can only be sent for pay periods that are due.",
    reminder_cooldown: "A reminder was sent less than an hour ago. You can send another one later.",
  },
};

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

export async function listPayroll(): Promise<PayrollList> {
  const j = await post("list", {});
  return { canManage: j.canManage === true, canRemind: j.canRemind === true, items: projectPeriods(j.items) };
}
export async function payrollStaff(clientId: string, outletId: string | null): Promise<PayrollStaffOption[]> {
  return projectStaffOptions((await post("staff", { clientId, outletId })).items);
}
export async function savePayroll(input: PayrollSaveInput): Promise<PayrollPeriod> {
  return item(await post("save", { ...input }));
}
export async function setPayrollStatus(p: PayrollPeriod, status: "due" | "paid"): Promise<PayrollPeriod> {
  return item(await post("status", { id: p.id, expectedRevision: p.revision, status }));
}
export async function remindPayroll(id: string): Promise<PayrollPeriod> {
  return item(await post("remind", { id }));
}
export async function personPayroll(personId: string): Promise<PersonPayrollRow[]> {
  return projectPersonRows((await post("person", { personId })).items);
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
