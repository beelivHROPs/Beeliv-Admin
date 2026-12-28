/**
 * LIVE Tests & Forms for Admin (docs/contracts/forms.sql through /api/admin/forms/*). The database decides who may build
 * (form.manage) and who may read results and mark (form.review; HR Officers only for their own clients' people).
 * Scores use the same pure rule as the preview (scoreSubmission: confirmed keys only, written answers wait for a person).
 */
import { errorFromReply, networkError } from "../../shared/error-messages";
import { RestrictedError, type AdapterEvent } from "../adapter";
import type { FormDefinition, FormSubmission } from "@/lib/forms/types";
import type { FormRow, FormSummary, QuestionSummary, ResultsPage, SubmissionDetail, SubmissionRow, TestsAdapter } from "./adapter";
import { scoreSubmission, type SubmissionHistoryEntry } from "./store";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const listeners = new Set<(e: AdapterEvent) => void>();
const emit = () => listeners.forEach((l) => l("reset"));
const formRevision = new Map<string, number>();
const subRevision = new Map<string, number>();

const REASON: Record<string, string> = {
  stale: "Someone changed this. Reload the page and try again.",
  incomplete: "Add at least one question before publishing.",
  invalid_request: "Check the questions: every question needs wording, and answer keys must point at real options.",
  not_found: "We can't find that. It may have been removed, or it is outside your clients.",
  unavailable: "This could not be completed. Please try again.",
};
async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/forms/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "forbidden", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw errorFromReply(j, undefined, REASON);
}

function toForm(v: unknown): FormDefinition & { submissionCount?: number } {
  const f = rec(v);
  formRevision.set(str(f.id), Number(f.revision) || 1);
  return {
    id: str(f.id), kind: f.kind === "appraisal" ? "appraisal" : "test", title: str(f.title), description: str(f.description),
    audience: f.audience === "staff" ? "staff" : "applicants", clientName: str(f.clientName) || undefined,
    vacancyId: str(f.vacancyId) || undefined, vacancyTitle: str(f.vacancyTitle) || undefined,
    status: f.status === "published" || f.status === "archived" ? f.status : "draft", version: Number(f.version) || 1,
    timeLimitMinutes: typeof f.timeLimitMinutes === "number" ? f.timeLimitMinutes : null, passMarkPercent: typeof f.passMarkPercent === "number" ? f.passMarkPercent : null,
    questions: arr(f.questions) as FormDefinition["questions"], updatedAt: str(f.updatedAt), updatedBy: str(f.updatedBy),
    repeatQuarterly: f.repeatQuarterly === true, period: str(f.period) || undefined,
    submissionCount: typeof f.submissionCount === "number" ? f.submissionCount : undefined,
  };
}
function toSubmission(v: unknown): FormSubmission {
  const s = rec(v);
  subRevision.set(str(s.id), Number(s.revision) || 1);
  const reco = str(s.recommendation);
  return {
    id: str(s.id), formId: str(s.formId), formVersion: Number(s.formVersion) || 1, takerId: str(s.takerId), takerName: str(s.takerName) || "Unknown",
    takerType: s.takerType === "staff" ? "staff" : "applicant", applicationId: str(s.applicationId) || undefined, vacancyId: str(s.vacancyId) || undefined,
    startedAt: str(s.startedAt), submittedAt: str(s.submittedAt) || null, status: s.status === "marked" ? "marked" : "submitted",
    answers: rec(s.answers) as FormSubmission["answers"], otherText: rec(s.otherText) as Record<string, string>, marks: rec(s.marks) as Record<string, number>,
    recommendation: reco === "proceed" || reco === "hold" || reco === "needs-another-stage" ? reco : null, markedBy: str(s.markedBy) || null,
  };
}
const toHistory = (v: unknown): SubmissionHistoryEntry[] =>
  arr(v).map((h) => ({ id: str(rec(h).id), submissionId: str(rec(h).submissionId), at: str(rec(h).at), actor: str(rec(h).actor), action: str(rec(h).action) }));

async function results(formId: string): Promise<{ form: FormDefinition; subs: FormSubmission[] } | null> {
  try {
    const j = await call("results", { id: formId });
    return { form: toForm(j.form), subs: arr(j.submissions).map(toSubmission) };
  } catch (e) {
    if (e instanceof RestrictedError) throw e;
    return null;
  }
}
async function detail(id: string): Promise<SubmissionDetail | null> {
  const j = await call("submission", { id }).catch((e) => {
    if (e instanceof RestrictedError) throw e;
    return null;
  });
  if (!j) return null;
  const form = toForm(j.form), submission = toSubmission(j.submission);
  return { form, submission, score: form.kind === "test" ? scoreSubmission(form, submission) : null, history: toHistory(j.history) };
}

/** Same counting as the preview summary (lib/admin/tests/mock.ts). Written answers carry no names. */
function summarize(form: FormDefinition, subs: FormSubmission[]): FormSummary {
  const questions: QuestionSummary[] = form.questions.map((q) => {
    const vals = subs.map((s) => ({ s, v: s.answers[q.id] })).filter((x) => x.v !== undefined && x.v !== "" && !(Array.isArray(x.v) && x.v.length === 0));
    const counts: QuestionSummary["counts"] = [];
    let average: number | null = null;
    const written: string[] = [];
    if (q.type === "single" || q.type === "multiple" || q.type === "dropdown") {
      const tally = new Map<string, number>();
      for (const { s, v } of vals) {
        for (const id of Array.isArray(v) ? v : [String(v)]) tally.set(id, (tally.get(id) ?? 0) + 1);
        if (s.otherText?.[q.id]) tally.set("__other", (tally.get("__other") ?? 0) + 1);
      }
      for (const o of q.options ?? []) counts.push({ label: o.label, count: tally.get(o.id) ?? 0 });
      if (q.allowOther) counts.push({ label: "Other", count: tally.get("__other") ?? 0 });
      if (!q.options) for (const [label, count] of tally) if (label !== "__other") counts.push({ label, count });
    } else if (q.type === "rating") {
      const nums = vals.map((x) => Number(x.v)).filter((n) => !Number.isNaN(n));
      average = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
      for (let n = 1; n <= (q.ratingMax ?? 5); n++) counts.push({ label: String(n), count: nums.filter((x) => x === n).length });
    } else {
      for (const { v } of vals) written.push(String(v));
    }
    return { questionId: q.id, prompt: q.prompt, type: q.type, answered: vals.length, counts, average, written };
  });
  return { form, submittedTotal: subs.length, questions };
}

export const liveTestsAdapter: TestsAdapter = {
  subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  async listForms(q) {
    const j = await call("list", {});
    const all: FormRow[] = arr(j.items).map(toForm).map((f) => ({
      id: f.id, title: f.title, kind: f.kind, audience: f.audience, clientName: f.clientName, vacancyTitle: f.vacancyTitle, vacancyId: f.vacancyId, status: f.status, version: f.version,
      questionCount: f.questions.length, submissionCount: f.submissionCount ?? 0, updatedAt: f.updatedAt, updatedBy: f.updatedBy,
    }));
    const tabCounts = { all: all.length, tests: all.filter((r) => r.kind === "test").length, appraisals: all.filter((r) => r.kind === "appraisal").length };
    const needle = q.search.trim().toLowerCase();
    const rows = all
      .filter((r) => (q.tab === "all" ? true : q.tab === "tests" ? r.kind === "test" : r.kind === "appraisal"))
      .filter((r) => !q.status || r.status === q.status)
      .filter((r) => !needle || `${r.title} ${r.clientName ?? ""}`.toLowerCase().includes(needle))
      .sort((a, b) => (q.sort === "title" ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt)));
    return { rows: rows.slice(0, q.pageSize), total: rows.length, tabCounts, workspaceEmpty: all.length === 0 };
  },
  async getForm(id) {
    const r = await results(id);
    return r ? { form: r.form, submissionCount: r.subs.length } : null;
  },
  // Live lists: nothing invented. Departments for "department" dropdowns are typed into the question for now.
  getFacets: async () => ({ clients: [], departments: [] }),
  async saveForm(input) {
    const { id, vacancyTitle: _title, vacancyId, ...rest } = input;
    const form = vacancyId ? { ...rest, vacancyId } : rest;
    void _title; // display only; the server reads the title from the job itself
    const j = await call("save", { id: id ?? null, revision: id ? formRevision.get(id) ?? null : null, form: { ...form, clientName: form.clientName ?? "" } });
    // vacancyId is sent only when a job is picked (absent = every applicant, which also clears an earlier job).
    emit();
    return toForm(j.item);
  },
  async setStatus(id, status) {
    const j = await call("action", { id, revision: formRevision.get(id) ?? null, action: status });
    emit();
    return toForm(j.item);
  },
  async duplicate(id) {
    const j = await call("action", { id, action: "duplicate" });
    emit();
    return toForm(j.item);
  },
  async listResults(formId, q): Promise<ResultsPage | null> {
    const r = await results(formId);
    if (!r) return null;
    const needle = q.search.trim().toLowerCase();
    const rows: SubmissionRow[] = r.subs
      .filter((s) => !needle || s.takerName.toLowerCase().includes(needle))
      .sort((a, b) => (q.sort === "newest" ? 1 : -1) * String(b.submittedAt ?? b.startedAt).localeCompare(String(a.submittedAt ?? a.startedAt)))
      .map((s) => ({ id: s.id, applicationId: s.applicationId, takerId: s.takerId, takerName: s.takerName, takerType: s.takerType, submittedAt: s.submittedAt, status: s.status, score: r.form.kind === "test" ? scoreSubmission(r.form, s) : null, recommendation: s.recommendation ?? null }));
    return { form: r.form, rows: rows.slice(0, q.pageSize), total: rows.length, submittedTotal: r.subs.length };
  },
  async getSummary(formId) {
    const r = await results(formId);
    return r ? summarize(r.form, r.subs) : null;
  },
  getSubmission: (id) => detail(id),
  async saveMarks(id, marks, recommendation) {
    const j = await call("mark", { id, revision: subRevision.get(id) ?? null, marks, recommendation: recommendation ?? null });
    emit();
    const form = toForm(j.form), submission = toSubmission(j.submission);
    return { form, submission, score: form.kind === "test" ? scoreSubmission(form, submission) : null, history: toHistory(j.history) };
  },
};
