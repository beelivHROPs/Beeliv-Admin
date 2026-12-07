/** Agreements service: the single door the hooks use. No business rules here. To go live: change the one `adapter` line. */
import type { AgreementsAdapter } from "./adapter";
import { mockAgreementsAdapter } from "./mock";
import { liveAgreementsAdapter } from "./live";
import { teamAccessMode } from "../team-access/mode";

/** Live sites: the published agreements, read only (./live.ts). Localhost preview: the sample fixture. */
const adapter: AgreementsAdapter = new Proxy({} as AgreementsAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveAgreementsAdapter : mockAgreementsAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeAgreements: AgreementsAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const listAgreementDocuments: AgreementsAdapter["listDocuments"] = () => adapter.listDocuments();
export const getAgreementDocument: AgreementsAdapter["getDocument"] = (id) => adapter.getDocument(id);
export const saveAgreementDraft: AgreementsAdapter["saveDraft"] = (id, body, rev) => adapter.saveDraft(id, body, rev);
export const publishAgreement: AgreementsAdapter["publish"] = (id, input) => adapter.publish(id, input);
export const listPublishedAgreements: AgreementsAdapter["listPublished"] = () => adapter.listPublished();
export const getPublicDocument: AgreementsAdapter["getPublicDocument"] = (id) => adapter.getPublicDocument(id);
