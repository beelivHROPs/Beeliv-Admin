/**
 * LIVE offers (POST /api/admin/offers/*, docs/contracts/offers.sql). Reshapes the server's answers only: role, scope, the pay
 * rule, state changes and which actions are allowed are all decided by the database.
 */
import { errorFromReply, networkError } from "../../shared/error-messages";
import { RestrictedError } from "../adapter";
import type { AdapterEvent } from "../adapter";
import type { OffersAdapter } from "./adapter";
import type { OfferAction, OfferDetail, OfferInput, OfferRow, OfferStatus, OfferTab } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const STATUSES: OfferStatus[] = ["draft", "pending-approval", "approved", "sent", "viewed", "accepted", "declined", "expired", "withdrawn"];
const ACTIONS: OfferAction[] = ["edit", "submit", "send", "withdraw", "resend", "convert", "approve"];
const TAB: Record<OfferTab, OfferStatus[] | null> = { all: null, draft: ["draft"], "pending-approval": ["pending-approval"], approved: ["approved"], sent: ["sent", "viewed"], accepted: ["accepted"], closed: ["declined", "expired", "withdrawn"] };
const DID: Record<string, string> = {
  created: "Created the draft offer", edited: "Edited the draft offer", submitted: "Submitted the offer for approval", approved: "Approved the offer", sent: "Sent the offer", resent: "Resent the offer",
  withdrawn: "Withdrew the offer", viewed: "Opened the offer", accepted: "Accepted the offer", declined: "Declined the offer", expired: "The offer expired without an answer",
  converted: "Confirmed the outlet and start date: staff record created", placed: "Placed at the outlet",
};
const WORD: Record<string, string> = { draft: "Draft", "pending-approval": "Submitted for approval", approved: "Approved", sent: "Sent", viewed: "Viewed", accepted: "Accepted", declined: "Declined", expired: "Expired", withdrawn: "Withdrawn" };

const listeners = new Set<(e: AdapterEvent) => void>();
const revisions = new Map<string, number>();

const REASON: Record<string, string> = {
  stale: "Someone changed this offer. Reload the page and try again.",
  invalid_request: "Check the details: the outlet, role, location and pay.",
  invalid_transition: "That isn't possible now. Reload the page to see the latest.",
  not_found: "We can't find that offer. It may be outside your clients.",
  dates: "Check the dates. The start date can't be in the past, and the response date must be within 90 days.",
  already_open: "This applicant already has an open offer.",
  note_required: "Add a reason.",
  person_unavailable: "This person's account isn't active, so they can't become staff.",
  outlet_inactive: "That client or outlet isn't active. Choose another outlet.",
  already_placed: "This person is already placed at an outlet. End that placement first.",
  inviter_unavailable: "The Head of Operations who approved them is no longer active. Ask an HR Manager to confirm this one.",
  no_signature: "Draw your signature first (Settings, My signature). It is printed on the offer letter when you send.",
};

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/offers/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "forbidden", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw errorFromReply(j, undefined, { ...REASON, unavailable: "This could not be completed. Please try again." });
}

function toRow(raw: unknown): OfferRow {
  const i = rec(raw);
  const status = STATUSES.find((s) => s === i.status) ?? "draft";
  revisions.set(str(i.id), Number(i.revision) || 1);
  return {
    id: str(i.id), reference: str(i.reference), applicant: { id: str(i.applicationId), name: str(i.applicant) || "Applicant" }, vacancyId: str(i.vacancyId), vacancy: str(i.vacancy), clientId: str(i.clientId), client: str(i.client),
    outletId: str(i.outletId), outlet: str(i.outlet), role: str(i.role), startDate: str(i.startDate), status, expiresAt: str(i.expiresOn) || null, updatedAt: str(i.updatedAt), needsAttention: status === "approved" || status === "accepted",
  };
}

function toDetail(raw: unknown): OfferDetail {
  const i = rec(raw);
  const row = toRow(raw);
  const approvedAt = str(i.approvedAt);
  const confirmedAt = str(i.confirmedAt);
  return {
    ...row, needsAttention: row.status === "approved" || (row.status === "accepted" && !confirmedAt), employmentType: str(i.employmentType), location: str(i.location), reportingTo: str(i.reportingTo),
    pay: arr(i.pay).map((x, n) => { const p = rec(x); return { key: `p${n}`, label: str(p.label), value: str(p.value), visibility: p.visibility === "internal" ? ("internal" as const) : ("public" as const) }; }),
    letterFileName: "",
    approval: approvedAt ? { state: "approved", by: str(i.approvedBy) || "Head of Operations", at: approvedAt } : row.status === "pending-approval" ? { state: "waiting", by: null, at: null } : null,
    sentAt: str(i.sentAt) || null, viewedAt: str(i.viewedAt) || null, respondedAt: str(i.respondedAt) || null, declineReason: str(i.declineReason) || null, withdrawReason: str(i.withdrawReason) || null,
    allowedActions: arr(i.actions).map(str).filter((a): a is OfferAction => ACTIONS.includes(a as OfferAction)),
    activation: confirmedAt ? { id: row.id, status: "pending-activation", createdAt: confirmedAt, createdBy: str(i.confirmedBy) || "Beeliv", clientName: row.client, outletName: row.outlet, role: row.role, startDate: row.startDate, staffReference: str(i.staffReference), placed: !!str(i.placedAt) } : null,
    history: arr(i.history).map((x) => { const h = rec(x); const from = str(h.from), to = str(h.to); return { id: str(h.id), at: str(h.at), actor: str(h.actor) || "Beeliv", action: DID[str(h.action)] ?? "Changed", from: from && from !== to ? WORD[from] ?? from : null, to: to && from !== to ? WORD[to] ?? to : null, reason: str(h.note) || undefined }; }).reverse(),
  };
}

type Ready = { applicationId: string; name: string; vacancyId: string; vacancy: string; clientId: string; outletId: string; role: string; location: string; employmentType: string; pay: string; startDate: string };
const PER: Record<string, string> = { hourly: "per hour", daily: "per day", weekly: "per week", monthly: "per month", yearly: "per year", annually: "per year", annual: "per year" };
/** The job's salary as one pay line value, e.g. "NGN 200,000 per month": the top of the published range, so no approval is needed. */
function payFrom(v: unknown): string {
  const s = rec(v);
  const top = typeof s.max === "number" ? s.max : typeof s.min === "number" ? s.min : null;
  if (top === null || !(top > 0)) return "";
  const per = PER[str(s.frequency).toLowerCase()];
  return `NGN ${Math.round(top).toLocaleString("en-NG")}${per ? ` ${per}` : ""}`;
}
async function load() {
  const j = await call("list", {});
  const ready: Ready[] = arr(j.ready).map((x) => { const r = rec(x); return { applicationId: str(r.applicationId), name: str(r.name) || "Applicant", vacancyId: str(r.vacancyId), vacancy: str(r.vacancy), clientId: str(r.clientId), outletId: str(r.outletId), role: str(r.role), location: str(r.location), employmentType: str(r.employmentType), pay: payFrom(r.salary), startDate: /^\d{4}-\d{2}-\d{2}$/.test(str(r.startDate)) ? str(r.startDate) : "" }; });
  const outlets = arr(j.outlets).map((x) => { const o = rec(x); return { id: str(o.id), clientId: str(o.clientId), name: str(o.name), client: str(o.client) }; });
  return { rows: arr(j.items).map(toRow), ready, outlets };
}
const uniq = <T, K>(items: T[], key: (t: T) => K) => [...new Map(items.map((i) => [key(i), i])).values()];

function body(i: OfferInput): Rec {
  return { outletId: i.outletId, role: i.role, employmentType: i.employmentType, location: i.location, reportingTo: i.reportingTo, startDate: i.startDate, expiresOn: i.expiresAt || null, pay: i.pay.map((p) => ({ label: p.label.trim(), value: p.value.trim(), visibility: p.visibility })) };
}
const act = async (id: string, action: string, extra: Rec = {}): Promise<OfferDetail> => toDetail((await call("action", { id, revision: revisions.get(id), action, ...extra })).item);
const notLive = (): never => {
  throw new Error("Not available on live.");
};

export const liveOffersAdapter: OffersAdapter = {
  subscribe(l) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  async listOffers(q) {
    const d = await load();
    const needle = q.search.trim().toLowerCase();
    const matched = d.rows.filter((r) => (!q.clientId || r.clientId === q.clientId) && (!q.vacancyId || r.vacancyId === q.vacancyId) && (!needle || [r.applicant.name, r.vacancy, r.client, r.outlet, r.role, r.reference].some((s) => s.toLowerCase().includes(needle))));
    const inTab = (t: OfferTab) => matched.filter((r) => !TAB[t] || TAB[t]!.includes(r.status));
    const rows = inTab(q.tab);
    const n = (t: OfferTab) => inTab(t).length;
    return {
      rows, total: rows.length, tabCounts: { all: n("all"), draft: n("draft"), "pending-approval": n("pending-approval"), approved: n("approved"), sent: n("sent"), accepted: n("accepted"), closed: n("closed") },
      facets: { clients: uniq(d.rows, (r) => r.clientId).map((r) => ({ id: r.clientId, name: r.client })), vacancies: uniq(d.rows, (r) => r.vacancyId).map((r) => ({ id: r.vacancyId, name: r.vacancy })) },
      canCreate: d.ready.length > 0, workspaceEmpty: d.rows.length === 0,
    };
  },
  async getOffer(id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    try {
      return toDetail((await call("get", { id })).item);
    } catch (e) {
      if ((e as { code?: string }).code === "not_found") return null;
      throw e;
    }
  },
  async getFacets() {
    const d = await load();
    const jobs = [...d.ready.map((r) => ({ id: r.vacancyId, name: r.vacancy, clientId: r.clientId, outletId: r.outletId, role: r.role, pay: r.pay, startDate: r.startDate, employmentType: r.employmentType })), ...d.rows.map((r) => ({ id: r.vacancyId, name: r.vacancy, clientId: r.clientId, outletId: r.outletId, role: r.role }))];
    return {
      applicants: uniq([...d.ready.map((r) => ({ id: r.applicationId, name: r.name, vacancyId: r.vacancyId })), ...d.rows.filter((r) => r.status === "draft").map((r) => ({ id: r.applicant.id, name: r.applicant.name, vacancyId: r.vacancyId }))], (a) => a.id),
      vacancies: uniq(jobs, (v) => v.id), clients: uniq(d.outlets, (o) => o.clientId).map((o) => ({ id: o.clientId, name: o.client })), outlets: d.outlets.map((o) => ({ id: o.id, clientId: o.clientId, name: o.name })),
      roles: uniq(jobs.map((j) => j.role).filter(Boolean), (r) => r), employmentTypes: uniq([...d.ready.map((r) => r.employmentType), "Full time", "Part time", "Contract"].filter(Boolean), (t) => t),
    };
  },
  createOffer: async (i) => toDetail((await call("save", { id: null, applicationId: i.applicantId, content: body(i) })).item),
  updateDraft: async (id, i) => toDetail((await call("save", { id, revision: revisions.get(id), content: body(i) })).item),
  submitForApproval: (id) => act(id, "submit"),
  approve: (id) => act(id, "approve"),
  send: (id) => act(id, "send"),
  withdraw: (id, reason) => act(id, "withdraw", { note: reason.trim() }),
  resend: (id, expiresAt) => act(id, "resend", { expiresOn: expiresAt }),
  convertToStaff: async (id, i) => toDetail((await call("confirm", { id, revision: revisions.get(id), outletId: i.outletId, role: i.role, startDate: i.startDate })).item),
  devSimulateOperationsApproval: async () => notLive(),
  devSimulateApplicantResponse: async () => notLive(),
};
