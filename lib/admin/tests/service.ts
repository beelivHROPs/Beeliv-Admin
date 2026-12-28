/**
 * TestsService: the single door the hooks use. Delegates to the active adapter and adds NO business rules.
 * To go live: change the one `adapter` line. (The taker screens read the shared store in ./store directly for now.)
 */
import type { TestsAdapter } from "./adapter";
import { mockTestsAdapter } from "./mock";
import { liveTestsAdapter } from "./live";
import { teamAccessMode } from "../team-access/mode";

/** Live sites: real forms and submissions (./live.ts, docs/contracts/forms.sql). Localhost preview: the sample store. */
const adapter: TestsAdapter = new Proxy({} as TestsAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveTestsAdapter : mockTestsAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeTests: TestsAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const listForms: TestsAdapter["listForms"] = (q) => adapter.listForms(q);
export const getForm: TestsAdapter["getForm"] = (id) => adapter.getForm(id);
export const getFacets: TestsAdapter["getFacets"] = () => adapter.getFacets();
export const saveForm: TestsAdapter["saveForm"] = (i) => adapter.saveForm(i);
export const setFormStatus: TestsAdapter["setStatus"] = (id, s) => adapter.setStatus(id, s);
export const duplicateForm: TestsAdapter["duplicate"] = (id) => adapter.duplicate(id);
export const listResults: TestsAdapter["listResults"] = (id, q) => adapter.listResults(id, q);
export const getSummary: TestsAdapter["getSummary"] = (id) => adapter.getSummary(id);
export const getSubmission: TestsAdapter["getSubmission"] = (id) => adapter.getSubmission(id);
export const saveMarks: TestsAdapter["saveMarks"] = (id, m, r) => adapter.saveMarks(id, m, r);

/** An applicant's test, for their profile: the job's own test first, then any test for every applicant they took. */
export interface ApplicantTest {
  formId: string;
  title: string;
  /** Null = the job has a test but this applicant has not sent it yet. */
  submissionId: string | null;
  recommendation: "proceed" | "hold" | "needs-another-stage" | null;
}
export async function findApplicantTest(applicationId: string, vacancyId: string): Promise<ApplicantTest | null> {
  const page = await adapter.listForms({ search: "", tab: "tests", status: "", sort: "updated", pageSize: 500 });
  const forApplicants = page.rows.filter((r) => r.audience === "applicants");
  const own = forApplicants.filter((r) => r.vacancyId === vacancyId);
  const general = forApplicants.filter((r) => !r.vacancyId);
  for (const f of [...own, ...general]) {
    const res = await adapter.listResults(f.id, { search: "", sort: "newest", pageSize: 5000 });
    const hit = res?.rows.find((x) => x.applicationId === applicationId);
    if (hit) return { formId: f.id, title: f.title, submissionId: hit.id, recommendation: hit.recommendation ?? null };
  }
  const first = own.find((f) => f.status === "published") ?? own[0];
  return first ? { formId: first.id, title: first.title, submissionId: null, recommendation: null } : null;
}

/** One applicant's test result, for the Applicants list "Good match" badge. */
export interface TestScore {
  percent: number | null;
  /** Answers still waiting for a person to mark them. */
  waiting: number;
}
/** The test results of every applicant to these jobs (only the jobs' own tests), by application id. */
export async function listTestScores(vacancyIds: string[]): Promise<Map<string, TestScore>> {
  const out = new Map<string, TestScore>();
  const want = new Set(vacancyIds);
  if (!want.size) return out;
  const page = await adapter.listForms({ search: "", tab: "tests", status: "", sort: "updated", pageSize: 500 });
  const forms = page.rows.filter((r) => r.audience === "applicants" && r.vacancyId && want.has(r.vacancyId));
  const results = await Promise.all(forms.map((f) => adapter.listResults(f.id, { search: "", sort: "newest", pageSize: 5000 }).catch(() => null)));
  for (const res of results) {
    for (const s of res?.rows ?? []) {
      if (!s.applicationId || !s.score || out.has(s.applicationId)) continue;
      out.set(s.applicationId, { percent: s.score.percent, waiting: s.score.awaitingMarking });
    }
  }
  return out;
}
