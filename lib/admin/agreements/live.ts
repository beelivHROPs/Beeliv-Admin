/**
 * LIVE agreements for Admin: the CURRENT published version of each agreement (admin_agreements_published), read only.
 * Editing and publishing new versions is a later step, so saveDraft / publish refuse. The public site's privacy / terms
 * read (getPublicDocument) is unchanged and still served by the existing adapter.
 */
import type { AgreementsAdapter } from "./adapter";
import { mockAgreementsAdapter } from "./mock";
import type { AgreementDetail, AgreementDocId, AgreementDocSummary, PublishedAgreement } from "./types";
import { opsInsights, rec, str } from "../ops/insights-api";

const later = async (): Promise<never> => {
  throw new Error("Editing agreements comes in a later step. The published versions are shown.");
};

async function load(): Promise<PublishedAgreement[]> {
  const j = await opsInsights("agreements");
  return (Array.isArray(j.items) ? j.items : []).map((raw) => {
    const r = rec(raw);
    const version = str(r.version) ? `v${str(r.version).replace(/^v/i, "")}` : null;
    const summary: AgreementDocSummary = {
      id: str(r.code) as AgreementDocId, title: str(r.title), code: str(r.code) || null, group: "accept", audience: str(r.audience) || null,
      currentVersion: version, publishedAt: str(r.publishedAt) || null, acceptanceCount: typeof r.acceptanceCount === "number" ? r.acceptanceCount : null, hasDraft: false,
    };
    return { summary, current: version ? { version, publishedAt: str(r.publishedAt), publishedBy: "Beeliv", changeNote: "", reaccept: false, bodyHash: str(r.bodyHash), body: str(r.body) } : null };
  });
}

export const liveAgreementsAdapter: AgreementsAdapter = {
  subscribe: () => () => {},
  listPublished: load,
  listDocuments: async () => (await load()).map((p) => p.summary),
  async getDocument(id): Promise<AgreementDetail> {
    const p = (await load()).find((x) => x.summary.id === id);
    if (!p) throw new Error("This agreement was not found.");
    return { summary: p.summary, draft: { body: "", revision: 0, updatedAt: null, updatedBy: null }, versions: p.current ? [p.current] : [] };
  },
  saveDraft: later,
  publish: later,
  getPublicDocument: (id) => mockAgreementsAdapter.getPublicDocument(id),
};
