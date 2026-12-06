/**
 * LIVE Documentation queue: one row per document of every applicant at the Documentation stage, read through the existing
 * per-application document read (recruitment_docs_admin_list, which re-checks role and client scope). Reviewing a document
 * (open, verify, ask for a new copy) stays on the applicant page (LiveDocuments), so a row opens that page.
 * Row ids are "app:<application id>:<slot>" (lib/admin/documentation/links.ts).
 */
import { RestrictedError } from "../adapter";
import { liveApplicantsAdapter } from "../applicants/live";
import type { DocumentationAdapter } from "./adapter";
import type { DocumentQueuePage, DocumentRow, DocumentStatus, DocumentTab } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const LABEL: Record<string, string> = { cv: "CV", "passport-photo": "Passport photograph", "valid-id": "Valid ID" };
const label = (slot: string) => LABEL[slot] ?? slot.split(/[-_]/).map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
const STATUS: Record<string, DocumentStatus> = { to_review: "needs-review", checking: "needs-review", missing: "missing", resubmission_required: "resubmission-required", verified: "verified" };
const ACTION: Record<string, string> = { to_review: "Review and verify", checking: "Virus check running", missing: "Waiting for the applicant", resubmission_required: "Waiting for a new copy", verified: "Nothing to do" };
const notHere = async (): Promise<never> => {
  throw new Error("Open the applicant to review this document.");
};

async function load(): Promise<DocumentRow[]> {
  const apps = (await liveApplicantsAdapter.listApplicants({ search: "", tab: "documentation", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "oldest", page: 1, pageSize: 200 })).rows;
  const lists = await Promise.all(apps.map(async (a) => {
    const res = await fetch("/api/admin/applicant-documents/list", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId: a.id }) }).catch(() => null);
    const j = rec(await res?.json().catch(() => null));
    if (["no_access", "unauthenticated", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
    return (j.ok === true && Array.isArray(j.documents) ? j.documents : []).map((raw) => {
      const d = rec(raw), state = str(d.state);
      return {
        id: `app:${a.id}:${str(d.slot)}`, owner: { id: a.id, kind: "applicant", name: a.name, reference: a.applicationRef }, reference: a.applicationRef,
        docType: label(str(d.slot)), stage: "pre-employment", context: `${a.vacancy} · ${a.client}`, vacancy: a.vacancy, uploadedAt: str(d.checkedAt) || null,
        status: STATUS[state] ?? "missing", reviewer: str(d.reviewedBy) || null, requiredAction: ACTION[state] ?? "Open the applicant",
      } satisfies DocumentRow;
    });
  }));
  return lists.flat();
}

const tabOf = (r: DocumentRow): DocumentTab => (r.status === "verified" ? "verified" : r.status === "missing" ? "missing" : r.status === "needs-review" ? "needs-review" : "resubmission");

export const liveDocumentationAdapter: DocumentationAdapter = {
  subscribe: () => () => {},
  async listDocuments(q): Promise<DocumentQueuePage> {
    const all = await load();
    const s = q.search.trim().toLowerCase();
    const filtered = all.filter((r) => (!q.docType || r.docType === q.docType) && (!q.vacancy || r.vacancy === q.vacancy)
      && (!q.reviewer || (q.reviewer === "__none" ? !r.reviewer : r.reviewer === q.reviewer))
      && (!s || [r.owner.name, r.reference, r.docType, r.vacancy].some((v) => v.toLowerCase().includes(s))));
    const tabCounts: Record<DocumentTab, number> = { "needs-review": 0, missing: 0, resubmission: 0, verified: 0 };
    for (const r of filtered) tabCounts[tabOf(r)]++;
    const rows = filtered.filter((r) => tabOf(r) === q.tab).sort((a, b) =>
      q.sort === "person" ? a.owner.name.localeCompare(b.owner.name) : q.sort === "type" ? a.docType.localeCompare(b.docType)
        : q.sort === "oldest" ? String(a.uploadedAt ?? "~").localeCompare(String(b.uploadedAt ?? "~")) : String(b.uploadedAt ?? "").localeCompare(String(a.uploadedAt ?? "")));
    const uniq = (v: (string | null)[]) => [...new Set(v.filter((x): x is string => !!x))].sort();
    return {
      rows: rows.slice(0, q.page * q.pageSize), total: rows.length, tabCounts,
      facets: { docTypes: uniq(all.map((r) => r.docType)), vacancies: uniq(all.map((r) => r.vacancy)), reviewers: uniq(all.map((r) => r.reviewer)) }, workspaceEmpty: all.length === 0,
    };
  },
  getDocument: async () => null,
  verify: notHere,
  requestResubmission: notHere,
  replace: notHere,
};
