/**
 * LIVE Client review list: every candidate Beeliv shared with a client (docs/contracts/candidate-admin-list.sql), for HR who
 * may already see that application. Read only here: sharing, withdrawing and the client's answer live on the applicant page
 * (LiveClientReview), so a row opens that page ("app:<application id>", see components/admin/client-review/meta.tsx).
 */
import { RestrictedError } from "../adapter";
import type { ClientReviewAdapter } from "./adapter";
import type { ClientDecision, ClientReviewPage, ClientReviewRow, ReviewTab } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const DECISIONS: ClientDecision[] = ["interested", "interview-requested", "not-suitable"];
const OPEN = ["submitted", "completed"];
const notHere = async (): Promise<never> => {
  throw new Error("Open the applicant to do this.");
};

async function load(): Promise<ClientReviewRow[]> {
  const res = await fetch("/api/admin/candidates/list", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: "{}" });
  const j = rec(await res.json().catch(() => null));
  if (["no_access", "unauthenticated", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  if (j.ok !== true) throw new Error("The client review list could not be loaded. Please try again.");
  const now = Date.now();
  return (Array.isArray(j.items) ? j.items : []).map((raw) => {
    const r = rec(raw);
    const withdrawn = !!str(r.withdrawnAt) || !OPEN.includes(str(r.lifecycle));
    const decision = (DECISIONS.find((d) => d === r.feedback) ?? "awaiting") as ClientDecision;
    const shared = str(r.sharedAt) || null;
    const waiting = !withdrawn && decision === "awaiting" && shared ? Math.max(0, Math.floor((now - Date.parse(shared)) / 86_400_000)) : null;
    return {
      id: `app:${str(r.applicationId)}`, applicantId: str(r.applicationId), candidateName: str(r.name), photoUrl: null, vacancyId: str(r.vacancyId), vacancy: str(r.position),
      clientId: str(r.clientId), client: str(r.client), outlet: str(r.outlet) || null, status: withdrawn ? "withdrawn" : "submitted", decision, recordedByHr: false,
      submittedAt: shared, daysWaiting: waiting, overdue: false,
      nextAction: withdrawn ? null : decision === "awaiting" ? "Waiting for the client" : decision === "not-suitable" ? "Decide the next step" : "Arrange the next step",
      needsAttention: !withdrawn && decision !== "awaiting",
    } satisfies ClientReviewRow;
  });
}

const tabOf = (r: ClientReviewRow): ReviewTab => (r.status === "withdrawn" ? "closed" : r.decision === "awaiting" ? "awaiting" : "feedback");

export const liveClientReviewAdapter: ClientReviewAdapter = {
  subscribe: () => () => {},
  async listSubmissions(q): Promise<ClientReviewPage> {
    const all = await load();
    const s = q.search.trim().toLowerCase();
    const filtered = all.filter((r) => (!q.clientId || r.clientId === q.clientId) && (!q.vacancyId || r.vacancyId === q.vacancyId)
      && (!s || [r.candidateName, r.vacancy, r.client, r.outlet ?? ""].some((v) => v.toLowerCase().includes(s))));
    const tabCounts: Record<ReviewTab, number> = { all: filtered.length, ready: 0, awaiting: 0, feedback: 0, closed: 0 };
    for (const r of filtered) tabCounts[tabOf(r)]++;
    const rows = filtered.filter((r) => q.tab === "all" || tabOf(r) === q.tab);
    const uniq = (pairs: [string, string][]) => [...new Map(pairs.filter(([id]) => id)).entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    return {
      rows: rows.slice(0, q.limit), total: rows.length, tabCounts,
      facets: { clients: uniq(all.map((r) => [r.clientId, r.client])), vacancies: uniq(all.map((r) => [r.vacancyId, r.vacancy])) }, workspaceEmpty: all.length === 0,
    };
  },
  getSubmission: async () => null,
  submitToClient: notHere,
  withdrawSubmission: notHere,
  recordFeedback: notHere,
  returnToShortlist: notHere,
};
