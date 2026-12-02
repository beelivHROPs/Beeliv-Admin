/**
 * LIVE Recruitment Reports: plain counts over the real records the signed-in person may already see, read through their
 * live modules (each re-checks role and client scope on the server): applications (applicants), interviews, offers and,
 * only when the jobs switch is on, jobs. Nothing new is stored and no rate, target or SLA rule is invented.
 * Lagos dates (UTC+1). A source that fails or is switched off simply counts as none.
 */
import type { ReportsAdapter } from "./adapter";
import type { ChartSpec, ReportChart, ReportColumn, ReportData, ReportEntry, ReportFacets, ReportQuery, ReportRow, Tone } from "./types";
import type { ApplicantRow } from "../applicants/types";
import type { InterviewRow } from "../interviews/types";
import type { OfferRow } from "../offers/types";
import type { VacancyRow } from "../vacancies/types";
import { liveApplicantsAdapter } from "../applicants/live";
import { listInterviews } from "../interviews/service";
import { listOffers } from "../offers/service";
import { listVacancies } from "../vacancies/service";
import { APPLICATION_STAGES } from "@/lib/applicant/types";

const safe = async <T,>(work: () => Promise<T[]>): Promise<T[]> => {
  try {
    return await work();
  } catch {
    return [];
  }
};

/* ---------- dates (Lagos) ---------- */
const lagosDay = (iso: string | null | undefined) => (iso ? new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10) : "");
const show = (day: string) => (day ? new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).replace("Sept", "Sep") : "");
const weekStart = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const wk = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const daysBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000));

const ENTRIES: ReportEntry[] = [
  { id: "vacancy", title: "Vacancy report", description: "Jobs opened, their status, and applications through to placements.", availability: "available", group: "recruitment", report: "vacancy" },
  { id: "pipeline", title: "Applicant pipeline", description: "Where applicants are, from application to placement.", availability: "available", group: "recruitment", report: "pipeline" },
  { id: "interview", title: "Interview report", description: "Interviews held, by stage and result.", availability: "available", group: "recruitment", report: "interview" },
  { id: "placement", title: "Placement report", description: "Accepted offers: applicants placed with clients and outlets.", availability: "available", group: "recruitment", report: "placement" },
  { id: "history", title: "Recruitment history", description: "Applications, interviews and offers in the period.", availability: "available", group: "recruitment", report: "history" },
];

type Sources = { apps: ApplicantRow[]; interviews: InterviewRow[]; offers: OfferRow[]; jobs: VacancyRow[] };
async function load(): Promise<Sources> {
  const jobsOn = process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED === "true";
  const [apps, interviews, offers, jobs] = await Promise.all([
    safe(async () => (await liveApplicantsAdapter.listApplicants({ search: "", tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 2000 })).rows),
    // No range: the interviews module reads three months back and three months ahead (its database limit per request).
    safe(async () => (await listInterviews({ search: "", tab: "all", stageId: "", vacancyId: "", interviewerId: "", range: null, sort: "soonest", page: 1, pageSize: 2000 })).rows),
    safe(async () => (await listOffers({ search: "", tab: "all", clientId: "", vacancyId: "" })).rows),
    jobsOn ? safe(async () => (await listVacancies({ search: "", tab: "all", status: "", department: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 500 })).rows) : Promise.resolve([] as VacancyRow[]),
  ]);
  return { apps, interviews, offers, jobs };
}

const outcomeOf = (a: ApplicantRow) => (a.status === "talent-pool" ? "Talent pool" : a.status === "rejected" ? "Not selected or withdrawn" : a.stage >= 7 ? "Placed" : "In progress");
const STATUS_LABEL: Record<string, string> = { draft: "Draft", "pending-approval": "Waiting for approval", published: "Open", "closing-soon": "Open", paused: "Paused", closed: "Closed", filled: "Filled", cancelled: "Cancelled" };
const IV_LABEL: Record<string, string> = { "to-schedule": "To schedule", scheduled: "Scheduled", completed: "Completed", cancelled: "Cancelled" };

function build(q: ReportQuery, s: Sources): ReportData {
  const inRange = (day: string) => !!day && day >= q.from && day <= q.to;
  const byClient = (clientId: string) => !q.clientId || clientId === q.clientId;
  const byJob = (vacancyId: string) => !q.vacancyId || vacancyId === q.vacancyId;
  const apps = s.apps.filter((a) => byClient(a.clientId) && byJob(a.vacancyId));
  const appOf = new Map(s.apps.map((a) => [a.id, a]));
  const gen = new Date().toISOString();
  const base = { report: q.report, generatedAt: gen, workspaceEmpty: false };
  const chart = (id: string, title: string, spec: ChartSpec, summary: string): ReportChart => ({ id, title, spec, summary });
  const segs = (pairs: [string, string, number, Tone][]) => pairs.map(([key, label, value, tone]) => ({ key, label, value, tone }));
  const trendOf = (days: string[], unit: string): ChartSpec => {
    const m = new Map<string, number>();
    for (const d of days) m.set(weekStart(d), (m.get(weekStart(d)) ?? 0) + 1);
    return { kind: "trend", unit, points: [...m].sort(([a], [b]) => a.localeCompare(b)).map(([w, v]) => ({ id: w, label: wk(w), sub: "week of", title: `Week of ${show(w)}`, value: v })) };
  };
  const appHref = (id: string) => `/admin/recruitment/applicants/${id}`;

  if (q.report === "vacancy") {
    const jobs = s.jobs.filter((v) => byClient(v.client.id) && (!q.vacancyId || v.id === q.vacancyId));
    const rows = jobs.filter((v) => inRange(lagosDay(v.postedAt)));
    const forJob = (v: VacancyRow) => s.apps.filter((a) => a.vacancyId === v.id);
    const st = (label: string) => rows.filter((v) => STATUS_LABEL[v.status] === label).length;
    const applied = rows.reduce((n, v) => n + forJob(v).length, 0);
    const placed = rows.reduce((n, v) => n + forJob(v).filter((a) => a.stage >= 7).length, 0);
    const cols: ReportColumn[] = [{ key: "v", label: "Job" }, { key: "c", label: "Client and outlet" }, { key: "s", label: "Status" }, { key: "o", label: "Opened" }, { key: "n", label: "Openings", align: "right" }, { key: "a", label: "Applied", align: "right" }, { key: "sl", label: "Shortlisted", align: "right" }, { key: "p", label: "Placed", align: "right" }];
    const trs: ReportRow[] = rows.map((v) => ({ id: v.id, href: `/admin/recruitment/vacancies/${v.id}`, cells: { v: v.title, c: v.outlet ? `${v.client.name}, ${v.outlet.name}` : v.client.name, s: STATUS_LABEL[v.status] ?? v.status, o: show(lagosDay(v.postedAt)), n: String(v.openings), a: String(forJob(v).length), sl: String(forJob(v).filter((a) => a.stage >= 1).length), p: String(forJob(v).filter((a) => a.stage >= 7).length) } }));
    return {
      ...base, title: "Vacancy report", workspaceEmpty: jobs.length === 0,
      kpis: [{ key: "n", label: "Jobs opened", value: String(rows.length) }, { key: "o", label: "Open now", value: String(st("Open")) }, { key: "f", label: "Filled", value: String(st("Filled")) }, { key: "a", label: "Applications", value: String(applied), sub: `${placed} placed` }],
      charts: [
        chart("by-vac", "Applications by job", { kind: "bars", rows: rows.map((v) => ({ key: v.id, label: v.title, value: forJob(v).length })).sort((a, b) => b.value - a.value) }, `Applications for each of ${rows.length} jobs.`),
        chart("by-status", "Jobs by status", { kind: "donut", centerValue: String(rows.length), centerLabel: "jobs", segments: segs([["open", "Open", st("Open"), "ok"], ["filled", "Filled", st("Filled"), "info"], ["paused", "Paused", st("Paused"), "warn"], ["closed", "Closed", st("Closed"), "mute"]]) }, `${rows.length} jobs by status.`),
      ],
      columns: cols, rows: trs, total: trs.length,
    };
  }

  if (q.report === "pipeline") {
    const rows = apps.filter((a) => inRange(lagosDay(a.appliedAt)));
    const reached = (i: number) => rows.filter((a) => a.stage >= i).length;
    const out = (o: string) => rows.filter((a) => outcomeOf(a) === o).length;
    const cols: ReportColumn[] = [{ key: "a", label: "Applicant" }, { key: "v", label: "Job" }, { key: "c", label: "Client" }, { key: "d", label: "Applied" }, { key: "s", label: "Furthest stage" }, { key: "o", label: "Outcome" }];
    return {
      ...base, title: "Applicant pipeline", workspaceEmpty: s.apps.length === 0,
      kpis: [{ key: "a", label: "Applications", value: String(rows.length) }, { key: "s", label: "Shortlisted", value: String(reached(1)) }, { key: "i", label: "Interviewed", value: String(reached(2)) }, { key: "p", label: "Placed", value: String(reached(7)) }],
      charts: [
        chart("funnel", "Applicants by furthest stage", { kind: "bars", rows: APPLICATION_STAGES.map((label, i) => ({ key: String(i), label, value: reached(i) })) }, "Applicants who reached each stage."),
        chart("outcome", "Outcome", { kind: "donut", centerValue: String(rows.length), centerLabel: "applications", segments: segs([["prog", "In progress", out("In progress"), "plum"], ["placed", "Placed", out("Placed"), "ok"], ["pool", "Talent pool", out("Talent pool"), "info"], ["no", "Not selected or withdrawn", out("Not selected or withdrawn"), "mute"]]) }, "Applications by outcome."),
        chart("trend", "Applications per week", trendOf(rows.map((a) => lagosDay(a.appliedAt)), "applications"), "Applications received each week."),
      ],
      columns: cols, total: rows.length,
      rows: [...rows].sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)).map((a) => ({ id: a.id, href: appHref(a.id), cells: { a: a.name, v: a.vacancy, c: a.client, d: show(lagosDay(a.appliedAt)), s: APPLICATION_STAGES[a.stage] ?? "", o: outcomeOf(a) } })),
    };
  }

  if (q.report === "interview") {
    const all = s.interviews.filter((i) => byJob(i.vacancyId) && (!q.clientId || appOf.get(i.applicantId)?.clientId === q.clientId));
    const rows = all.filter((i) => inRange(lagosDay(i.at)));
    const n = (st: string) => rows.filter((i) => i.status === st).length;
    const byWeek = new Map<string, Record<string, number>>();
    for (const i of rows) {
      const w = weekStart(lagosDay(i.at));
      const rec = byWeek.get(w) ?? {};
      rec[i.status] = (rec[i.status] ?? 0) + 1;
      byWeek.set(w, rec);
    }
    const stages = [...new Set(rows.map((i) => i.stageName || "Interview"))];
    const cols: ReportColumn[] = [{ key: "a", label: "Applicant" }, { key: "v", label: "Job" }, { key: "s", label: "Stage" }, { key: "d", label: "Date" }, { key: "o", label: "Status" }];
    return {
      ...base, title: "Interview report", workspaceEmpty: all.length === 0,
      kpis: [{ key: "n", label: "Interviews", value: String(rows.length) }, { key: "c", label: "Completed", value: String(n("completed")) }, { key: "s", label: "Scheduled", value: String(n("scheduled")) }, { key: "x", label: "Cancelled", value: String(n("cancelled")) }],
      charts: [
        chart("weekly", "Interviews per week", { kind: "stacked", points: [...byWeek].sort(([a], [b]) => a.localeCompare(b)).map(([w, rec]) => ({ id: w, label: wk(w), sub: "week of", title: `Week of ${show(w)}`, segments: segs([["completed", "Completed", rec.completed ?? 0, "ok"], ["scheduled", "Scheduled", rec.scheduled ?? 0, "info"], ["cancelled", "Cancelled", rec.cancelled ?? 0, "mute"]]) })) }, "Interviews each week by status."),
        chart("stage", "Interviews by stage", { kind: "bars", rows: stages.map((st) => ({ key: st, label: st, value: rows.filter((i) => (i.stageName || "Interview") === st).length })) }, "Interviews by stage."),
      ],
      columns: cols, total: rows.length,
      rows: [...rows].sort((a, b) => String(b.at).localeCompare(String(a.at))).map((i) => ({ id: i.id, href: `/admin/recruitment/interviews/${i.id}`, cells: { a: i.candidateName, v: i.vacancy, s: i.stageName || "Interview", d: show(lagosDay(i.at)), o: IV_LABEL[i.status] ?? i.status } })),
    };
  }

  if (q.report === "placement") {
    const all = s.offers.filter((o) => o.status === "accepted" && byClient(o.clientId) && byJob(o.vacancyId));
    const rows = all.filter((o) => inRange(o.startDate));
    const days = rows.map((o) => {
      const a = appOf.get(o.applicant.id);
      return a ? daysBetween(lagosDay(a.appliedAt), o.startDate) : null;
    }).filter((d): d is number => d !== null);
    const avg = days.length ? Math.round(days.reduce((x, y) => x + y, 0) / days.length) : null;
    const clients = new Map(rows.map((o) => [o.clientId, o.client]));
    const cols: ReportColumn[] = [{ key: "a", label: "Applicant" }, { key: "c", label: "Client and outlet" }, { key: "r", label: "Role" }, { key: "p", label: "Starts" }, { key: "d", label: "Days from application", align: "right" }];
    return {
      ...base, title: "Placement report", workspaceEmpty: all.length === 0,
      kpis: [{ key: "n", label: "Placements", value: String(rows.length) }, { key: "c", label: "Clients served", value: String(clients.size) }, { key: "d", label: "Average days to place", value: avg === null ? "None" : String(avg), sub: "application to start date" }],
      charts: [
        chart("by-client", "Placements by client", { kind: "bars", rows: [...clients].map(([id, name]) => ({ key: id, label: name, value: rows.filter((o) => o.clientId === id).length })).sort((a, b) => b.value - a.value) }, "Placements for each client."),
        chart("trend", "Placements per week", trendOf(rows.map((o) => o.startDate), "placements"), "Placements starting each week."),
      ],
      columns: cols, total: rows.length,
      rows: [...rows].sort((a, b) => b.startDate.localeCompare(a.startDate)).map((o) => {
        const a = appOf.get(o.applicant.id);
        return { id: o.id, href: `/admin/recruitment/offers/${o.id}`, cells: { a: o.applicant.name, c: o.outlet ? `${o.client}, ${o.outlet}` : o.client, r: o.role, p: show(o.startDate), d: a ? String(daysBetween(lagosDay(a.appliedAt), o.startDate)) : "" } };
      }),
    };
  }

  /* history: applications received, interviews and offer updates in the period */
  type Ev = { id: string; day: string; who: string; job: string; type: string; href: string; appId: string; jobId: string };
  const evs: Ev[] = [
    ...apps.map((a) => ({ id: `a:${a.id}`, day: lagosDay(a.appliedAt), who: a.name, job: a.vacancy, type: "Application received", href: appHref(a.id), appId: a.id, jobId: a.vacancyId })),
    ...s.interviews.filter((i) => i.at && byJob(i.vacancyId) && (!q.clientId || appOf.get(i.applicantId)?.clientId === q.clientId))
      .map((i) => ({ id: `i:${i.id}`, day: lagosDay(i.at), who: i.candidateName, job: i.vacancy, type: `Interview ${IV_LABEL[i.status]?.toLowerCase() ?? i.status}`, href: `/admin/recruitment/interviews/${i.id}`, appId: i.applicantId, jobId: i.vacancyId })),
    ...s.offers.filter((o) => byClient(o.clientId) && byJob(o.vacancyId) && o.status !== "draft")
      .map((o) => ({ id: `o:${o.id}`, day: lagosDay(o.updatedAt), who: o.applicant.name, job: o.vacancy, type: `Offer ${o.status.replace("-", " ")}`, href: `/admin/recruitment/offers/${o.id}`, appId: o.applicant.id, jobId: o.vacancyId })),
  ];
  const rows = evs.filter((e) => inRange(e.day));
  const kind = (t: string) => t.split(" ")[0];
  const types = [...new Set(rows.map((e) => kind(e.type)))];
  const cols: ReportColumn[] = [{ key: "a", label: "Applicant" }, { key: "w", label: "When" }, { key: "v", label: "Job" }, { key: "e", label: "Event" }];
  return {
    ...base, title: "Recruitment history", workspaceEmpty: evs.length === 0,
    kpis: [{ key: "e", label: "Events", value: String(rows.length) }, { key: "a", label: "Applicants involved", value: String(new Set(rows.map((e) => e.appId)).size) }, { key: "v", label: "Jobs involved", value: String(new Set(rows.map((e) => e.jobId)).size) }],
    charts: [
      chart("types", "Events by type", { kind: "bars", rows: types.map((t) => ({ key: t, label: t, value: rows.filter((e) => kind(e.type) === t).length })).sort((a, b) => b.value - a.value) }, "Recruitment events by type."),
      chart("trend", "Events per week", trendOf(rows.map((e) => e.day), "events"), "Recruitment events each week."),
    ],
    columns: cols, total: rows.length,
    rows: [...rows].sort((a, b) => b.day.localeCompare(a.day)).map((e) => ({ id: e.id, href: e.href, cells: { a: e.who, w: show(e.day), v: e.job, e: e.type } })),
  };
}

export const liveReportsAdapter: ReportsAdapter = {
  subscribe: () => () => {},
  listReports: async () => ENTRIES,
  async getFacets(): Promise<ReportFacets> {
    const s = await load();
    const clients = new Map<string, string>();
    const jobs = new Map<string, { id: string; name: string; clientId: string }>();
    for (const a of s.apps) {
      if (a.clientId) clients.set(a.clientId, a.client);
      if (a.vacancyId) jobs.set(a.vacancyId, { id: a.vacancyId, name: a.vacancy, clientId: a.clientId });
    }
    for (const o of s.offers) if (o.clientId) clients.set(o.clientId, o.client);
    for (const v of s.jobs) {
      clients.set(v.client.id, v.client.name);
      jobs.set(v.id, { id: v.id, name: v.title, clientId: v.client.id });
    }
    const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
    return { clients: [...clients].map(([id, name]) => ({ id, name })).sort(byName), vacancies: [...jobs.values()].sort(byName) };
  },
  getReport: async (q) => build(q, await load()),
};
