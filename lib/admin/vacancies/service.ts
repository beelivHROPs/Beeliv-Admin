/**
 * VacancyService: the single door the hooks use. Delegates to the active
 * adapter and adds NO business rules. To go live: change the one `adapter` line.
 */
import type { VacancyAdapter } from "./adapter";
import { mockVacancyAdapter } from "./mock";
import { liveVacancyAdapter } from "./live";
import { teamAccessMode } from "../team-access/mode";

const jobsLive = process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED === 'true';
const adapter: VacancyAdapter = jobsLive ? liveVacancyAdapter : mockVacancyAdapter;
/** Lead rule: sample data never shows on a live deployment. Until the jobs switch is on there, every screen that reads jobs gets none. */
const sampleBlocked = () => !jobsLive && teamAccessMode() === "live";

export const subscribeVacancies: VacancyAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const getConfig: VacancyAdapter["getConfig"] = () => adapter.getConfig();
export const listVacancies: VacancyAdapter["listVacancies"] = async (q) => {
  const page = await adapter.listVacancies(q);
  if (!sampleBlocked()) return page;
  const tabCounts = Object.fromEntries(Object.keys(page.tabCounts).map((k) => [k, 0])) as typeof page.tabCounts;
  return { ...page, rows: [], total: 0, tabCounts, facets: { departments: [], clients: [], recruiters: [] }, workspaceEmpty: true };
};
export const getVacancy: VacancyAdapter["getVacancy"] = async (id) => (sampleBlocked() ? null : adapter.getVacancy(id));
export const createVacancy: VacancyAdapter["createVacancy"] = (i, n) => adapter.createVacancy(i, n);
export const updateVacancy: VacancyAdapter["updateVacancy"] = (id, i, n, revision) => adapter.updateVacancy(id, i, n, revision);
export const performAction: VacancyAdapter["performAction"] = (id, i, revision) => adapter.performAction(id, i, revision);
