"use client";

/**
 * Ops Home data (ops-home-v2 board). Each card loads on its own; a card whose source fails or does not exist yet stays
 * null and shows the approved calm empty state, never sample data on live.
 *
 * LIVE (teamAccessMode() === "live"): attendance (listAttendance -> live workforce adapter), payroll (lib/admin/payroll/live.ts),
 * applicants (liveApplicantsAdapter), open jobs (live vacancies, only when the vacancies backend flag is on), compliance
 * (staff-documentation hr-queue totals), HR coverage (hr_coverage_list) and the Home summary (/api/admin/summary).
 * Approvals read real waiting selections and offers (lib/admin/ops/live.ts). Activity has NO live source yet, so on
 * live that card is null.
 * PROTOTYPE: the same calls return the in-memory sample sources (consistent with the other Admin mocks).
 */
import { listAttendance } from "@/lib/admin/workforce/service";
import { listPayroll } from "@/lib/admin/payroll/live";
import { bucketOf, sumKobo, type PayrollPeriod } from "@/lib/admin/payroll/types";
import { liveApplicantsAdapter } from "@/lib/admin/applicants/live";
import { listApplicants as sampleApplicants } from "@/lib/admin/applicants/service";
import { listVacancies } from "@/lib/admin/vacancies/service";
import { listApprovals } from "@/lib/admin/ops/service";
import { listActivity } from "@/lib/admin/ops/activity-service";
import type { ActivityEvent } from "@/lib/admin/ops/activity-types";
import type { ApprovalRow } from "@/lib/admin/ops/types";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { parseHomeSummary, type HomeSummary } from "@/components/admin/overview/live-home-model";

export interface AttendanceToday {
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  /** Shifts in the last 7 days with no check-out recorded. */
  incomplete: number;
  incompleteClients: string[];
}
export interface PayrollMonth {
  label: string;
  due: number;
  paid: number;
  overdue: number;
  reported: number;
  overdueClients: number;
  stillDue: number;
  /** The most overdue period (the urgent banner). */
  worstOverdue: PayrollPeriod | null;
  reportedPeriods: PayrollPeriod[];
}
export interface Compliance {
  total: number;
  verified: number;
  review: number;
  missing: number;
  expired: number;
  /** Prototype only: worst clients first. Live has no per-client figure yet. */
  worst: { name: string; pct: number }[];
}
export interface OpsHomeData {
  live: boolean;
  approvals: ApprovalRow[] | null;
  attendance: AttendanceToday | null;
  payroll: PayrollMonth | null;
  pipeline: { stage: number; count: number }[] | null;
  applicants: number | null;
  openJobs: number | null;
  compliance: Compliance | null;
  activity: ActivityEvent[] | null;
  /** Live: /api/admin/summary. Prototype: sample counts. */
  staffUnplaced: number | null;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const settle = async <T,>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch {
    return null;
  }
};

async function attendance(): Promise<AttendanceToday | null> {
  const now = new Date();
  const page = await listAttendance({ search: "", tab: "all", from: iso(new Date(now.getTime() - 6 * 86_400_000)), to: iso(now), clientId: "", outletId: "", pageSize: 2000 });
  const today = page.rows.filter((r) => r.date === iso(now));
  const open = page.rows.filter((r) => r.flags.includes("no-check-out"));
  return {
    present: today.filter((r) => r.status === "present").length,
    late: today.filter((r) => r.status === "late").length,
    absent: today.filter((r) => r.status === "absent").length,
    onLeave: today.filter((r) => r.status === "on-leave").length,
    incomplete: open.length,
    incompleteClients: [...new Set(open.map((r) => r.client))],
  };
}

async function payroll(): Promise<PayrollMonth | null> {
  const list = await listPayroll();
  const now = new Date();
  const month = iso(now).slice(0, 7);
  const sent = list.items.filter((p) => p.status !== "draft" && p.status !== "cancelled");
  const thisMonth = sent.filter((p) => p.dueDate.slice(0, 7) === month);
  const overdue = sent.filter((p) => bucketOf(p) === "overdue").sort((a, b) => b.daysLate - a.daysLate);
  const reported = sent.filter((p) => p.status === "reported");
  return {
    label: now.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    due: sumKobo(thisMonth.map((p) => p.total)),
    paid: sumKobo(thisMonth.filter((p) => p.status === "paid").map((p) => p.total)),
    overdue: sumKobo(overdue.map((p) => p.total)),
    reported: sumKobo(reported.map((p) => p.total)),
    overdueClients: new Set(overdue.map((p) => p.clientId)).size,
    stillDue: thisMonth.filter((p) => p.status !== "paid").length,
    worstOverdue: overdue[0] ?? null,
    reportedPeriods: reported,
  };
}

const APPLICANT_QUERY = { search: "", tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 500 } as const;
async function pipeline(live: boolean): Promise<{ stages: { stage: number; count: number }[]; total: number } | null> {
  const page = live ? await liveApplicantsAdapter.listApplicants({ ...APPLICANT_QUERY }) : await sampleApplicants({ ...APPLICANT_QUERY } as never);
  const counts = new Map<number, number>();
  const rows = (page?.rows ?? []) as { stage: number; status: string }[];
  for (const a of rows) if (a.status === "active" || a.status === "hold") counts.set(a.stage, (counts.get(a.stage) ?? 0) + 1);
  return { stages: [...counts].sort((a, b) => a[0] - b[0]).map(([stage, count]) => ({ stage, count })), total: rows.length };
}

async function openJobs(live: boolean): Promise<number | null> {
  // Live vacancies are only read when their backend flag is on (same rule as LiveDesignedHome).
  if (live && process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED !== "true") return null;
  const page = await listVacancies({ search: "", tab: "open", status: "", department: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 1 });
  return page.tabCounts.open;
}

async function queueTotal(state: string): Promise<number> {
  const res = await fetch("/api/admin/staff-documentation/hr-queue", {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ page: 1, pageSize: 1, state, search: "" }),
  });
  const reply = (await res.json().catch(() => null)) as { ok?: unknown; value?: { total?: unknown } } | null;
  const total = reply?.value?.total;
  if (!res.ok || reply?.ok !== true || typeof total !== "number" || !Number.isSafeInteger(total)) throw new Error("unavailable");
  return total;
}
async function compliance(live: boolean): Promise<Compliance | null> {
  if (!live) return { total: 48, verified: 44, review: 2, missing: 1, expired: 1, worst: [{ name: "Demo Events Centre Kano", pct: 55 }, { name: "Demo Lounge Lagos", pct: 71 }] };
  const [total, verified, review, missing, expired] = await Promise.all(["", "verified", "available", "requested", "expired"].map(queueTotal));
  return { total, verified, review, missing, expired, worst: [] };
}

async function summary(live: boolean): Promise<number | null> {
  if (!live) return 5;
  const res = await fetch("/api/admin/summary", { cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
  const s: HomeSummary | null = res.ok ? parseHomeSummary(await res.json()) : null;
  return s?.staffUnplaced.status === "available" ? s.staffUnplaced.count : null;
}

export async function loadOpsHome(): Promise<OpsHomeData> {
  const live = teamAccessMode() === "live";
  const [att, pay, pipe, jobs, comp, unplaced, approvals, activity] = await Promise.all([
    settle(attendance()),
    settle(payroll()),
    settle(pipeline(live)),
    settle(openJobs(live)),
    settle(compliance(live)),
    settle(summary(live)),
    // No live approvals / activity source yet: null on live (calm empty state), sample in the prototype.
    // Live: real waiting selections and offers (lib/admin/ops/live.ts); localhost: the sample fixture.
    settle(listApprovals({ search: "", tab: "waiting", kind: "", clientId: "" }).then((p) => p.rows)),
    // Live: real history (lib/admin/ops/activity-live.ts); localhost: the sample fixture.
    settle(listActivity({ search: "", action: "", actorId: "", entityType: "", range: "" }).then((p) => p.rows.slice(0, 4))),
  ]);
  return {
    live,
    approvals,
    attendance: att,
    payroll: pay,
    pipeline: pipe?.stages ?? null,
    applicants: pipe?.total ?? null,
    openJobs: jobs,
    compliance: comp,
    activity,
    staffUnplaced: unplaced,
  };
}
