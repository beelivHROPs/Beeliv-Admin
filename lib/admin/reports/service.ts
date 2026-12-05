/** ReportsService: the single door the hooks use. Delegates to the active adapter and adds NO business rules. To go live: change the one `adapter` line. */
import type { ReportsAdapter } from "./adapter";
import { mockReportsAdapter } from "./mock";
import { liveReportsAdapter } from "./live";
import { teamAccessMode } from "../team-access/mode";

/** Live sites: counts over real records (./live.ts). Localhost preview: the sample fixture. */
const adapter: ReportsAdapter = new Proxy({} as ReportsAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveReportsAdapter : mockReportsAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeReports: ReportsAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const listReports: ReportsAdapter["listReports"] = () => adapter.listReports();
export const getReportFacets: ReportsAdapter["getFacets"] = () => adapter.getFacets();
export const getReport: ReportsAdapter["getReport"] = (q) => adapter.getReport(q);
