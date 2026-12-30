/**
 * VacancyService: the single door the hooks use. Delegates to the active
 * adapter and adds NO business rules. To go live: change the one `adapter` line.
 */
import type { VacancyAdapter } from "./adapter";
import { mockVacancyAdapter } from "./mock";
import { liveVacancyAdapter } from "./live";
import { teamAccessMode } from "../team-access/mode";
import { liveApplicantsAdapter } from "../applicants/live";
import type { ApplicantRow } from "../applicants/types";
import type { JobStop, VacancyCounts } from "./types";
import type { Journey, JourneyStepKind } from "@/lib/journeys/types";

const jobsLive = process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED === 'true';
const adapter: VacancyAdapter = jobsLive ? liveVacancyAdapter : mockVacancyAdapter;
/** Lead rule: sample data never shows on a live deployment. Until the jobs switch is on there, every screen that reads jobs gets none. */
const sampleBlocked = () => !jobsLive && teamAccessMode() === "live";

export const subscribeVacancies: VacancyAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const getConfig: VacancyAdapter["getConfig"] = () => adapter.getConfig();
/**
 * Live jobs come back without applicant numbers (the jobs backend doesn't count applications). Count them here from
 * the real applications list, so a job card shows who applied. Cumulative, like the board: applied >= shortlisted >=
 * interviewed >= placed. If the applications can't be read, the numbers stay "unavailable" (never invented).
 */
type Tally = { counts: VacancyCounts; reached: number[] };
function countsFrom(rows: ApplicantRow[]): Map<string, Tally> {
  const out = new Map<string, Tally>();
  for (const r of rows) {
    const t = out.get(r.vacancyId) ?? { counts: { applications: 0, shortlisted: 0, interviewed: 0, placed: 0 }, reached: [0, 0, 0, 0, 0, 0, 0, 0] };
    const c = t.counts;
    c.applications += 1;
    if (r.stage >= 2 || (r.stage === 1 && r.shortlisted)) c.shortlisted += 1;
    if (r.stage >= 2) c.interviewed += 1;
    if (r.stage >= 7) c.placed += 1;
    for (let i = 0; i <= Math.min(r.stage, 7); i++) t.reached[i] += 1;
    out.set(r.vacancyId, t);
  }
  return out;
}
async function liveCounts(vacancyId = ""): Promise<Map<string, Tally> | null> {
  try {
    const page = await liveApplicantsAdapter.listApplicants({ search: "", tab: "all", stage: "", vacancyId, clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 10_000 });
    return countsFrom(page.rows);
  } catch {
    return null;
  }
}

/**
 * The job card's three stops (lead 2026-12-30): "Applied", then the job's own two most important steps, in the order
 * they happen. A job with no interview never shows "Interview". Each step counts everyone who has reached it.
 */
const STEP_STOP: Partial<Record<JourneyStepKind, { key: JobStop["key"]; label: string; stage: number }>> = {
  interview: { key: "interview", label: "Interview", stage: 2 },
  "documents-after-selection": { key: "documents", label: "Documents", stage: 3 },
  "operations-decision": { key: "approval", label: "Approval", stage: 5 },
  offer: { key: "offer", label: "Offer", stage: 5 },
  onboarding: { key: "onboarding", label: "Onboarding", stage: 6 },
};
const STEP_PRIORITY: JourneyStepKind[] = ["interview", "offer", "documents-after-selection", "onboarding", "operations-decision"];
function jobStops(journey: Journey, t: Tally | undefined): JobStop[] {
  const reached = t?.reached ?? [0, 0, 0, 0, 0, 0, 0, 0];
  const picked = STEP_PRIORITY.filter((k) => journey.some((s) => s.kind === k))
    .slice(0, 2)
    .map((k) => STEP_STOP[k]!)
    .sort((a, b) => a.stage - b.stage);
  const stops: JobStop[] = picked.map((p) => ({ key: p.key, label: p.label, count: reached[p.stage] }));
  if (stops.length < 2) stops.unshift({ key: "shortlisted", label: "Shortlisted", count: t?.counts.shortlisted ?? 0 });
  if (stops.length < 2) stops.push({ key: "offer", label: "Offer", count: reached[5] });
  return [{ key: "applied", label: "Applied", count: t?.counts.applications ?? 0 }, ...stops];
}
const ZERO: VacancyCounts = { applications: 0, shortlisted: 0, interviewed: 0, placed: 0 };

export const listVacancies: VacancyAdapter["listVacancies"] = async (q) => {
  const page = await adapter.listVacancies(q);
  if (jobsLive && page.rows.some((r) => r.countsReady === false)) {
    // Each job's own steps come from its detail (the list doesn't carry them); fetched together, read memory caches them.
    const [counts, journeys] = await Promise.all([
      liveCounts(),
      Promise.all(page.rows.map((r) => adapter.getVacancy(r.id).then((d) => d?.journey ?? null, () => null))),
    ]);
    if (counts)
      page.rows = page.rows.map((r, i) => {
        if (r.countsReady !== false) return r;
        const t = counts.get(r.id);
        const j = journeys[i];
        return { ...r, counts: t?.counts ?? ZERO, countsReady: true, ...(j ? { stops: jobStops(j, t) } : {}) };
      }) as typeof page.rows;
  }
  if (!sampleBlocked()) return page;
  const tabCounts = Object.fromEntries(Object.keys(page.tabCounts).map((k) => [k, 0])) as typeof page.tabCounts;
  return { ...page, rows: [], total: 0, tabCounts, facets: { departments: [], clients: [], recruiters: [] }, workspaceEmpty: true };
};
export const getVacancy: VacancyAdapter["getVacancy"] = async (id) => {
  if (sampleBlocked()) return null;
  const v = await adapter.getVacancy(id);
  if (!v || !jobsLive || v.countsReady !== false) return v;
  const counts = await liveCounts(id);
  if (!counts) return v;
  const t = counts.get(id);
  return { ...v, counts: t?.counts ?? ZERO, countsReady: true, stops: jobStops(v.journey, t) } as typeof v;
};
export const createVacancy: VacancyAdapter["createVacancy"] = (i, n) => adapter.createVacancy(i, n);
export const updateVacancy: VacancyAdapter["updateVacancy"] = (id, i, n, revision) => adapter.updateVacancy(id, i, n, revision);
export const performAction: VacancyAdapter["performAction"] = (id, i, revision) => adapter.performAction(id, i, revision);
