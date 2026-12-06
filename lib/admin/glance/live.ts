/**
 * LIVE Business at a glance: plain counts over real records the signed-in person may already see, read through their live
 * modules (each re-checks role and client scope on the server). Nothing new is stored; no money, rates or targets.
 *   - Placements: accepted offers, dated by start date (offers module). Days to place: application date to start date.
 *   - Funnel: applications by stage (applicants module) plus offers sent.
 *   - Client requests: staff requests (requests API); "waiting too long" is HR coverage's own figure (over 4 hours).
 *   - Clients, HR in charge, staff placed, by-HR table: HR coverage (Head of Operations and HR Manager; HR Officers fall back
 *     to the clients seen in their own requests and applications).
 *   - Open jobs: jobs module, ONLY when the jobs switch is on; otherwise the tile is left out and said on screen.
 * A source that fails or is not available counts as none; never sample data.
 */
import type { GlanceAdapter } from "./adapter";
import type { GlanceClientRow, GlanceData, GlanceDelta, GlanceHrRow, GlanceScope, GlanceTile, Workload } from "./types";
import type { ApplicantRow } from "../applicants/types";
import type { OfferRow } from "../offers/types";
import type { HrCoverage } from "../ops/hr-coverage";
import { liveApplicantsAdapter } from "../applicants/live";
import { listOffers } from "../offers/service";
import { listHrCoverage } from "../ops/hr-coverage";
import { listVacancies } from "../vacancies/service";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const sum = (a: number[]) => a.reduce((n, x) => n + x, 0);
const safe = async <T,>(work: () => Promise<T>): Promise<T | null> => {
  try {
    return await work();
  } catch {
    return null;
  }
};

/* Lagos dates (UTC+1) */
const lagosDay = (iso: string) => (iso ? new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10) : "");
function monthRange(back: number) {
  const now = new Date(Date.now() + 3_600_000);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back + 1, 0));
  const opts = { timeZone: "UTC" } as const;
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10), label: first.toLocaleDateString("en-GB", { ...opts, month: "short" }), title: first.toLocaleDateString("en-GB", { ...opts, month: "long", year: "numeric" }) };
}
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000));

function delta(now: number, before: number, unit: string, higherIsGood: boolean | null): GlanceDelta {
  if (now === before) return { dir: "same", text: "Same as last month", good: null };
  const up = now > before;
  return { dir: up ? "up" : "down", text: `${Math.abs(now - before)}${unit ? ` ${unit}` : ""} ${up ? "more" : "fewer"} than last month`, good: higherIsGood === null ? null : up === higherIsGood };
}
/** Same relative rule as the approved preview: compared with the average officer's load (no fixed target). */
function workloadOf(score: number, mean: number): Workload {
  if (mean === 0) return "Light";
  const r = score / mean;
  return r < 0.7 ? "Light" : r > 1.3 ? "Heavy" : "Balanced";
}

type Req = { clientId: string; client: string; status: string };
async function requests(): Promise<Req[]> {
  const res = await fetch("/api/admin/requests/list", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: "{}" });
  const j = rec(await res.json().catch(() => null));
  if (j.ok !== true || !Array.isArray(j.items)) return [];
  return j.items.map((raw) => {
    const r = rec(raw);
    return { clientId: str(r.clientId), client: str(r.clientName), status: str(r.status) };
  });
}

async function build(scope: GlanceScope): Promise<GlanceData> {
  const jobsOn = process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED === "true";
  const [apps, offers, coverage, reqs, jobs] = await Promise.all([
    safe(async () => (await liveApplicantsAdapter.listApplicants({ search: "", tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 2000 })).rows),
    safe(async () => (await listOffers({ search: "", tab: "all", clientId: "", vacancyId: "" })).rows),
    safe<HrCoverage>(() => listHrCoverage()),
    safe(requests),
    jobsOn ? safe(async () => (await listVacancies({ search: "", tab: "open", status: "", department: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 500 })).rows) : Promise.resolve(null),
  ]);
  const applicants: ApplicantRow[] = apps ?? [];
  const allOffers: OfferRow[] = offers ?? [];
  const openRequests = (reqs ?? []).filter((r) => r.status !== "closed");
  const appOf = new Map(applicants.map((a) => [a.id, a]));

  // Clients: HR coverage when available (Operations / HR Manager), else the clients this person's own records show.
  const clientNames = new Map<string, string>();
  for (const c of coverage?.clients ?? []) clientNames.set(c.clientId, c.name);
  if (!coverage) {
    for (const r of reqs ?? []) if (r.clientId) clientNames.set(r.clientId, r.client);
    for (const a of applicants) if (a.clientId) clientNames.set(a.clientId, a.client);
    for (const o of allOffers) if (o.clientId) clientNames.set(o.clientId, o.client);
  }

  const months = [5, 4, 3, 2, 1, 0].map(monthRange);
  const placed = allOffers.filter((o) => o.status === "accepted" && o.startDate);
  const placedIn = (m: { from: string; to: string }) => placed.filter((o) => o.startDate >= m.from && o.startDate <= m.to);
  const monthTotals = months.map((m) => placedIn(m).length);
  const daysIn = (m: { from: string; to: string }) => placedIn(m).flatMap((o) => {
    const a = appOf.get(o.applicant.id);
    return a ? [daysBetween(lagosDay(a.appliedAt), o.startDate)] : [];
  });
  const avg = (a: number[]) => (a.length ? Math.round(sum(a) / a.length) : null);
  const dNow = avg(daysIn(months[5])), dPrev = avg(daysIn(months[4]));
  const thisMonth = months[5];

  const waitingStatuses = ["submitted", "under-review"];
  const openJobsBy = (id: string) => (jobs ?? []).filter((v) => v.client.id === id).length;
  const coverageOf = new Map((coverage?.clients ?? []).map((c) => [c.clientId, c]));
  const byClient: GlanceClientRow[] = [...clientNames].map(([id, name]) => {
    const cov = coverageOf.get(id);
    return {
      id, name, openJobs: jobsOn ? openJobsBy(id) : 0,
      requestsWaiting: openRequests.filter((r) => r.clientId === id && waitingStatuses.includes(r.status)).length,
      placementsMonth: placedIn(thisMonth).filter((o) => o.clientId === id).length,
      hr: cov ? (cov.inCharge?.name ?? null) : null,
      statusLabel: "Active", statusTone: "ok" as const, href: `/admin/clients/${id}`,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const late = sum((coverage?.clients ?? []).map((c) => c.lateRequests));
  const waitingClients = new Set(openRequests.filter((r) => waitingStatuses.includes(r.status)).map((r) => r.clientId)).size;
  const staffPlaced = sum((coverage?.clients ?? []).map((c) => c.staff));
  const tiles: GlanceTile[] = [
    { key: "placements", icon: "placements", label: "Placements this month", value: String(monthTotals[5]), delta: delta(monthTotals[5], monthTotals[4], "", true), href: "/admin/recruitment/offers?tab=accepted" },
    { key: "days", icon: "days", label: "Average days to place", value: dNow === null ? "None" : String(dNow), sub: "from application to start date", delta: dNow !== null && dPrev !== null ? delta(dNow, dPrev, "days", false) : null, href: "/admin/reports/placement" },
    ...(jobsOn ? [{ key: "jobs", icon: "jobs" as const, label: "Open jobs", value: String((jobs ?? []).length), delta: null, href: "/admin/recruitment/vacancies?tab=open" }] : []),
    { key: "requests", icon: "requests", label: "Open client requests", value: String(openRequests.length), sub: late ? `${late} waiting too long` : "None waiting too long", subTone: late ? "bad" : undefined, delta: null, href: "/admin/inbox" },
    { key: "waiting", icon: "waiting", label: "Clients waiting on us", value: String(waitingClients), sub: "request not yet picked up", delta: null, href: "/admin/inbox" },
    ...(coverage ? [{ key: "staff", icon: "staff" as const, label: "Active staff placed", value: String(staffPlaced), delta: null, href: "/admin/staff/directory" }] : []),
  ];

  const offered = new Set(allOffers.filter((o) => o.status !== "draft" && o.status !== "pending-approval" && o.status !== "approved").map((o) => o.applicant.id));
  const funnel = [
    { key: "Applied", label: "Applied", value: applicants.length },
    { key: "Shortlisted", label: "Shortlisted", value: applicants.filter((a) => a.stage >= 1).length },
    { key: "Interviewed", label: "Interviewed", value: applicants.filter((a) => a.stage >= 2).length },
    { key: "Offered", label: "Offered", value: applicants.filter((a) => offered.has(a.id)).length },
    { key: "Placed", label: "Placed", value: applicants.filter((a) => a.stage >= 7).length },
  ];
  const charts = [
    { id: "per-month", title: "Placements per month", subtitle: "Last 6 months", spec: { kind: "trend" as const, unit: "placements", points: months.map((m, i) => ({ id: m.from, label: m.label, sub: "", title: m.title, value: monthTotals[i] })) }, summary: "Placements starting each month over the last six months." },
    { id: "funnel", title: "Applicant funnel", subtitle: "All applications", spec: { kind: "bars" as const, rows: funnel }, summary: "Applicants who reached each stage, from applied to placed." },
  ];

  let byHr: GlanceHrRow[] | null = null;
  if (scope === "all" && coverage) {
    const raw = coverage.officers.map((h) => {
      const mine = byClient.filter((r) => coverageOf.get(r.id)?.inCharge?.personId === h.personId);
      return { id: h.personId, name: h.name, clients: h.clients, openJobs: sum(mine.map((r) => r.openJobs)), requestsWaiting: sum(mine.map((r) => r.requestsWaiting)), placementsMonth: sum(mine.map((r) => r.placementsMonth)) };
    });
    const scores = raw.map((r) => r.clients + r.openJobs + r.requestsWaiting);
    const mean = scores.length ? sum(scores) / scores.length : 0;
    byHr = raw.map((r, i) => ({ ...r, workload: workloadOf(scores[i], mean) })).sort((a, b) => a.name.localeCompare(b.name));
  }

  const notShown = [
    ...(jobsOn ? [] : ["Open jobs: shown once jobs are switched on."]),
    ...(coverage ? [] : ["Active staff placed and HR in charge: shown to the HR Manager and the Head of Operations."]),
    "New enquiries and how many became clients: no enquiry data is available to this screen yet.",
  ];
  return {
    scope, generatedAt: new Date().toISOString(), tiles, charts, byClient, byHr, notShown,
    workspaceEmpty: clientNames.size === 0 && applicants.length === 0 && allOffers.length === 0,
  };
}

export const liveGlanceAdapter: GlanceAdapter = {
  subscribe: () => () => {},
  getGlance: (scope) => build(scope),
};
