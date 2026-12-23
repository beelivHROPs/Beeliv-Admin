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
import type { VacancyCounts } from "./types";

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
function countsFrom(rows: ApplicantRow[]): Map<string, VacancyCounts> {
  const out = new Map<string, VacancyCounts>();
  for (const r of rows) {
    const c = out.get(r.vacancyId) ?? { applications: 0, shortlisted: 0, interviewed: 0, placed: 0 };
    c.applications += 1;
    if (r.stage >= 2 || (r.stage === 1 && r.shortlisted)) c.shortlisted += 1;
    if (r.stage >= 2) c.interviewed += 1;
    if (r.stage >= 7) c.placed += 1;
    out.set(r.vacancyId, c);
  }
  return out;
}
async function liveCounts(vacancyId = ""): Promise<Map<string, VacancyCounts> | null> {
  try {
    const page = await liveApplicantsAdapter.listApplicants({ search: "", tab: "all", stage: "", vacancyId, clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 10_000 });
    return countsFrom(page.rows);
  } catch {
    return null;
  }
}
const ZERO: VacancyCounts = { applications: 0, shortlisted: 0, interviewed: 0, placed: 0 };

export const listVacancies: VacancyAdapter["listVacancies"] = async (q) => {
  const page = await adapter.listVacancies(q);
  if (jobsLive && page.rows.some((r) => r.countsReady === false)) {
    const counts = await liveCounts();
    if (counts) page.rows = page.rows.map((r) => (r.countsReady === false ? { ...r, counts: counts.get(r.id) ?? ZERO, countsReady: true } : r)) as typeof page.rows;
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
  return counts ? ({ ...v, counts: counts.get(id) ?? ZERO, countsReady: true } as typeof v) : v;
};
export const createVacancy: VacancyAdapter["createVacancy"] = (i, n) => adapter.createVacancy(i, n);
export const updateVacancy: VacancyAdapter["updateVacancy"] = (id, i, n, revision) => adapter.updateVacancy(id, i, n, revision);
export const performAction: VacancyAdapter["performAction"] = (id, i, revision) => adapter.performAction(id, i, revision);
