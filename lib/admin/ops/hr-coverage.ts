"use client";

/**
 * HR coverage, browser side: POST /api/admin/hr-coverage/<action> (lib/server/ops/hr-coverage.ts) on live. In the local
 * prototype (teamAccessMode() !== "live", the same switch as lib/admin/payroll/live.ts) every call goes to the in-memory
 * SAMPLE source in ./hr-coverage-mock.ts instead; live never reads sample data. Failures become plain-English ExplainedErrors.
 */
import { useCallback, useEffect, useState } from "react";
import { ExplainedError, errorFromReply, networkError } from "@/lib/shared/error-messages";
import type { LoadStatus } from "@/lib/admin/types";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import * as mock from "./hr-coverage-mock";
import { projectCoverage, type HrAssignInput, type HrCoverage } from "./hr-coverage-types";

export type { CoverageClient, CoverageClientOfficer, CoverageOfficer, CoverageOutlet, HrAssignInput, HrCoverage } from "./hr-coverage-types";
export { clientsWithoutHr } from "./hr-coverage-types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);

const MESSAGES: Record<string, string> = {
  not_an_officer: "That person is not an active HR Officer any more. Reload and choose someone else.",
  not_found: "This client isn't active any more. Reload to see the latest.",
  invalid_request: "Choose an HR officer and at least one outlet of this client.",
  no_access: "Only the Head of Operations can assign HR officers.",
};

async function post(action: string, body: Rec): Promise<Rec> {
  let res: Response;
  try {
    res = await fetch(`/api/admin/hr-coverage/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  } catch {
    throw networkError();
  }
  const j = rec(await res.json().catch(() => null));
  if (j?.ok === true) return j;
  throw errorFromReply(j, undefined, MESSAGES);
}

const sample = () => teamAccessMode() !== "live";
async function viaMock<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ExplainedError) throw new ExplainedError(e.code, MESSAGES[e.code] ?? e.message);
    throw e;
  }
}

/* A write refreshes every open coverage view (the page, Ops Home and the sidebar badge). */
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export async function listHrCoverage(): Promise<HrCoverage> {
  if (sample()) return viaMock(mock.mockListCoverage);
  return projectCoverage(await post("list", {}));
}
export async function assignHr(input: HrAssignInput): Promise<void> {
  if (sample()) await viaMock(() => mock.mockAssignHr(input));
  else await post("assign", { clientId: input.clientId, personId: input.personId, outletIds: input.outletIds, inCharge: input.inCharge, replace: input.replace });
  changed();
}
export async function unassignHr(clientId: string, personId: string): Promise<void> {
  if (sample()) await viaMock(() => mock.mockUnassignHr(clientId, personId));
  else await post("unassign", { clientId, personId });
  changed();
}

const RESTRICTED = new Set(["no_access", "forbidden", "unauthenticated", "mfa_required"]);

/** `{ data, status, retry }` (same shape as the other Admin hooks). `enabled: false` never fetches. */
export function useHrCoverage(enabled = true): { data: HrCoverage | null; status: LoadStatus; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: number; data: HrCoverage | null; failed: "error" | "restricted" | null } | null>(null);
  useEffect(() => {
    const l = () => setAttempt((a) => a + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    listHrCoverage().then(
      (data) => !cancelled && setResult({ key: attempt, data, failed: null }),
      (e: unknown) => !cancelled && setResult({ key: attempt, data: null, failed: e instanceof ExplainedError && RESTRICTED.has(e.code) ? "restricted" : "error" }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, enabled]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  // While a refresh after a write is running, keep showing the last list (no flash back to the skeleton).
  if (!result || result.key !== attempt) return result?.data ? { data: result.data, status: "ready", retry } : { data: null, status: "loading", retry };
  if (result.failed) return { data: null, status: result.failed, retry };
  return { data: result.data, status: result.data && result.data.clients.length ? "ready" : "empty", retry };
}
