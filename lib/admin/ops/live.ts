/**
 * LIVE Approvals (Head of Operations): what is really waiting for the Head of Operations, read through the live modules
 * that already own the decision (the database re-checks role and state on every read and decision):
 *   - Selections: applications whose documents are verified and await approval (recruitment_application_hoo_decide).
 *   - Offers: offers whose pay needs Head of Operations approval (status "pending-approval", offer_admin_action approve).
 * A row opens the applicant or offer page, where Approve / Decline already work, so this adapter never decides itself.
 * Ids are prefixed ("sel:" / "ofr:") so components/admin/ops/meta.ts can link to the right page.
 */
import type { OpsApprovalsAdapter } from "./adapter";
import type { ApprovalRow, ApprovalsPage, OpsSummary } from "./types";
import { liveApplicantsAdapter } from "../applicants/live";
import { listOffers } from "../offers/service";

const safe = async <T,>(work: () => Promise<T[]>): Promise<T[]> => {
  try {
    return await work();
  } catch {
    return [];
  }
};

async function waiting(): Promise<ApprovalRow[]> {
  const [apps, offers] = await Promise.all([
    safe(async () => (await liveApplicantsAdapter.listApplicants({ search: "", tab: "approval", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "oldest", page: 1, pageSize: 500 })).rows),
    safe(async () => (await listOffers({ search: "", tab: "pending-approval", clientId: "", vacancyId: "" })).rows),
  ]);
  const selections: ApprovalRow[] = apps.map((a) => ({
    id: `sel:${a.id}`, reference: a.applicationRef, kind: "selection", applicant: { id: a.id, name: a.name }, vacancy: a.vacancy, role: a.vacancy,
    clientId: a.clientId, client: a.client, outlet: a.outlet, status: "waiting", submittedAt: a.updatedAt, submittedBy: a.recruiter?.name ?? "HR", decidedAt: null,
  }));
  const offerRows: ApprovalRow[] = offers.map((o) => ({
    id: `ofr:${o.id}`, reference: o.reference, kind: "offer", applicant: { id: o.applicant.id, name: o.applicant.name }, vacancy: o.vacancy, role: o.role,
    clientId: o.clientId, client: o.client, outlet: o.outlet, status: "waiting", submittedAt: o.updatedAt, submittedBy: "HR", decidedAt: null,
  }));
  return [...selections, ...offerRows].sort((x, y) => x.submittedAt.localeCompare(y.submittedAt));
}

export const liveOpsApprovalsAdapter: OpsApprovalsAdapter = {
  subscribe: () => () => {},
  async getSummary(): Promise<OpsSummary> {
    const rows = await waiting();
    return {
      waitingSelections: rows.filter((r) => r.kind === "selection").length, waitingOffers: rows.filter((r) => r.kind === "offer").length,
      sentBack: 0, approved: 0, oldestWaitingAt: rows[0]?.submittedAt ?? null,
    };
  },
  async listApprovals(q): Promise<ApprovalsPage> {
    const all = await waiting();
    const s = q.search.trim().toLowerCase();
    // Decisions are recorded on the applicant and offer pages (their history), so only "Waiting" is listed here.
    const rows = q.tab !== "waiting" ? [] : all.filter((r) => (!q.kind || r.kind === q.kind) && (!q.clientId || r.clientId === q.clientId)
      && (!s || [r.applicant.name, r.vacancy, r.client, r.outlet, r.reference].some((v) => v.toLowerCase().includes(s))));
    const clients = new Map(all.map((r) => [r.clientId, r.client]));
    return {
      rows, total: rows.length, tabCounts: { waiting: all.length, approved: 0, "sent-back": 0 },
      facets: { clients: [...clients].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)) }, workspaceEmpty: all.length === 0,
    };
  },
  getApproval: async () => null,
  decide: async () => {
    throw new Error("Open the applicant or offer to decide.");
  },
};
