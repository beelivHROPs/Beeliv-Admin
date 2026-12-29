"use client";

/**
 * The Inbox's data. LIVE: /api/admin/inbox/* (docs/contracts/inbox.sql). Prototype: the existing sample cases
 * (lib/admin/inbox/mock.ts) shown through the same shape, so the screen has one code path. Adds no rules of its own.
 */
import { RestrictedError } from "../adapter";
import { errorFromReply, networkError } from "../../shared/error-messages";
import { teamAccessMode } from "../team-access/mode";
import { NotFoundError } from "./adapter";
import { mockInboxAdapter } from "./mock";
import type { InboxCaseDetail, InboxCaseSummary } from "./types";

export type CaseStatus = "new" | "open" | "waiting" | "escalated" | "resolved";
export const VIEWS = ["all", "unread", "mine", "unassigned", "late", "new", "open", "waiting", "escalated", "resolved"] as const;
export type CaseView = (typeof VIEWS)[number];
/** Conversation type filter (inbox_cases.source); null = every type. */
export type CaseType = "request" | "support" | "enquiry" | "talent";
export const CASE_TYPES: { value: CaseType; label: string }[] = [
  { value: "request", label: "Client requests" }, { value: "support", label: "Client support" },
  { value: "enquiry", label: "Website enquiries" }, { value: "talent", label: "Talent messages" },
];
/** ?type= on an Inbox link (e.g. /admin/inbox?type=request) opens the list already filtered to that type. */
export function typeFromUrl(): CaseType | null {
  if (typeof window === "undefined") return null;
  const t = new URLSearchParams(window.location.search).get("type");
  return CASE_TYPES.find((x) => x.value === t)?.value ?? null;
}
/** Prototype categories folded into the four live types. */
const MOCK_TYPE: Record<string, CaseType> = {
  request: "request", "workforce-request": "request", support: "support", "client-support": "support", "technical-account": "support",
  enquiry: "enquiry", "training-enquiry": "enquiry", talent: "talent", "staff-support": "talent", "candidate-feedback": "talent",
  "applicant-documents": "talent", "cant-attend": "talent",
};
export type Person = { id: string; name: string };
export type CaseRow = {
  id: string; source: string; reference: string; subject: string; senderName: string; clientId: string; clientName: string; outletName: string; status: CaseStatus;
  assignedTo: Person | null; createdAt: string; lastMessageAt: string; firstReplyAt: string; late: boolean; waitingSince: string; canReply: boolean;
  revision: number; preview: string; previewMine: boolean; unread: number;
};
export type CaseMessage = { id: string; kind: "inbound" | "reply" | "note" | "system"; body: string; at: string; by: string };
export type CaseList = { items: CaseRow[]; counts: Partial<Record<CaseView, number>>; canManage: boolean; canAssignOthers: boolean; more: boolean };
export type CaseSource = {
  kind: "enquiry" | "request"; name: string; email: string; phone: string; jobTitle: string; bestTime: string; business: string; outlet: string; location: string; needs: string[];
  recruitment: { roles: string; headcount: string; location: string; startDate: string } | null; training: { topics: string; teamSize: string } | null; message: string;
  role: string; headcount: string; department: string; startDate: string; reason: string; progress: string;
  /** Staff requests only (inbox_source): used to open the job form pre-filled and link the job back. */
  requestId: string; clientId: string; outletId: string;
};

/** "Create job from this request": the job form opens pre-filled and the saved job is linked to the request
 *  (VacancyForm reads ?fromRequest=). Null when it does not apply (not a request, closed, or jobs not live). */
export function createJobHref(s: CaseSource | null, outletName: string): string | null {
  if (!s || s.kind !== "request" || !s.requestId || !s.clientId || s.progress === "closed") return null;
  if (process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED !== "true" && process.env.NODE_ENV === "production") return null;
  const q = new URLSearchParams({ client: s.clientId, title: s.role, department: s.department, openings: /^\d{1,3}$/.test(s.headcount) ? s.headcount : "1", fromRequest: s.requestId });
  if (s.outletId) q.set("outlet", s.outletId);
  if (outletName) q.set("outletName", outletName);
  return `/admin/recruitment/vacancies/new?${q}`;
}
export type CaseFull = { row: CaseRow; messages: CaseMessage[]; people: Person[]; earlier: number };

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const inboxIsLive = () => teamAccessMode() === "live";
const PAGE = 30;

const listeners = new Set<() => void>();
export function subscribeCases(l: () => void) {
  listeners.add(l);
  const off = inboxIsLive() ? undefined : mockInboxAdapter.subscribe(l);
  return () => {
    listeners.delete(l);
    off?.();
  };
}
const changed = () => listeners.forEach((l) => l());

/* ---------------------------------------------------- live ---------------------------------------------------- */
const REASON: Record<string, string> = {
  stale: "This conversation changed since you opened it. It has been reloaded; check it and try again.",
  no_change: "That is already set.",
  email_not_ready: "Website visitors can't be answered from here yet. Call or email them using the details above.",
  person_cannot_open: "That person can't open this client's conversations. Give them the client first.",
  invalid_request: "Check what you entered and try again.",
};

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/inbox/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  const reason = str(j.reason);
  if (reason === "no_access" && action !== "list") throw new NotFoundError();
  if (["no_access", "unauthenticated", "forbidden", "mfa_required"].includes(reason)) throw new RestrictedError();
  throw errorFromReply(j, undefined, { ...REASON, unavailable: "This could not be completed. Please try again." });
}

function row(raw: unknown): CaseRow {
  const r = rec(raw), p = rec(r.preview), a = rec(r.assignedTo);
  const status = (["new", "open", "waiting", "escalated", "resolved"] as const).find((s) => s === r.status) ?? "open";
  return {
    id: str(r.id), source: str(r.source), reference: str(r.reference), subject: str(r.subject), senderName: str(r.senderName) || "Unknown", clientId: str(r.clientId), clientName: str(r.clientName),
    outletName: str(r.outletName), status, assignedTo: str(a.id) ? { id: str(a.id), name: str(a.name) } : null, createdAt: str(r.createdAt), lastMessageAt: str(r.lastMessageAt),
    firstReplyAt: str(r.firstReplyAt), late: r.late === true, waitingSince: str(r.waitingSince), canReply: r.canReply === true, revision: Number(r.revision) || 1,
    preview: str(p.body), previewMine: p.kind === "reply", unread: Number(r.unread) || 0,
  };
}

/* ---------------------------------------------------- prototype ---------------------------------------------------- */
// Like live: website visitors (sender kind "public") have no account, so they get no in-app reply, only notes.
const fromMock = (c: InboxCaseSummary): CaseRow => {
  const late = !c.lastFromUs && c.status !== "resolved" && Date.now() - Date.parse(c.lastActivityAt) > 4 * 3_600_000;
  return {
    id: c.id, source: c.category, reference: c.reference, subject: c.subject, senderName: c.sender.name, clientId: "", clientName: c.sender.organisation ?? "", outletName: "",
    status: c.status === "waiting-on-sender" ? "waiting" : c.status, assignedTo: c.assignedTo, createdAt: c.lastActivityAt, lastMessageAt: c.lastActivityAt, firstReplyAt: "",
    late, waitingSince: late ? c.lastActivityAt : "", canReply: c.sender.kind !== "public", revision: 1, preview: c.preview, previewMine: c.lastFromUs, unread: c.unread ? Math.max(1, c.unreadCount) : 0,
  };
};
const keep = (r: CaseRow, v: CaseView, me: string) =>
  v === "all" || (v === "unread" ? r.unread > 0 : v === "mine" ? r.assignedTo?.id === me : v === "unassigned" ? !r.assignedTo && r.status !== "resolved" : v === "late" ? r.late : r.status === v);

/* ---------------------------------------------------- the door ---------------------------------------------------- */
export async function listCases(view: CaseView, search: string, before?: string, type: CaseType | null = null): Promise<CaseList> {
  if (inboxIsLive()) {
    const j = await call("list", { view, search, ...(before ? { before } : {}), ...(type ? { type } : {}) });
    const items = arr(j.items).map(row).filter((r) => r.id);
    const c = rec(j.counts);
    return { items, counts: Object.fromEntries(VIEWS.map((v) => [v, Number(c[v]) || 0])), canManage: j.canManage === true, canAssignOthers: j.canAssignOthers === true, more: items.length >= PAGE };
  }
  const l = await mockInboxAdapter.getList();
  const all = l.cases.map(fromMock).filter((r) => !type || MOCK_TYPE[r.source] === type);
  const q = search.trim().toLowerCase();
  const items = all.filter((r) => keep(r, view, l.me.id) && (!q || [r.reference, r.subject, r.senderName, r.clientName, r.preview].some((x) => x.toLowerCase().includes(q))));
  return { items, counts: Object.fromEntries(VIEWS.map((v) => [v, all.filter((r) => keep(r, v, l.me.id)).length])), canManage: l.permissions.canReply, canAssignOthers: l.permissions.canAssign, more: false };
}

export async function getCaseFull(id: string, mark: boolean): Promise<CaseFull> {
  if (inboxIsLive()) {
    const j = await call("get", { id, mark });
    return {
      row: row(j.case), earlier: Number(j.earlier) || 0,
      people: arr(j.people).map((p) => ({ id: str(rec(p).id), name: str(rec(p).name) })),
      messages: arr(j.messages).map((m) => {
        const x = rec(m);
        return { id: str(x.id), kind: (["inbound", "reply", "note"] as const).find((k) => k === x.kind) ?? "system", body: str(x.body), at: str(x.at), by: str(x.by) };
      }),
    };
  }
  const { detail: d, assignees } = await mockInboxAdapter.getCase(id);
  if (mark && d.unread) void mockInboxAdapter.markRead(id).catch(() => undefined);
  return { row: { ...fromMock(d), createdAt: d.createdAt }, people: assignees, earlier: 0, messages: mockMessages(d) };
}

function mockMessages(d: InboxCaseDetail): CaseMessage[] {
  return [
    ...d.messages.map((m): CaseMessage => ({ id: m.id, kind: m.direction === "inbound" ? "inbound" : "reply", body: m.body, at: m.createdAt, by: m.authorName })),
    ...d.notes.map((n): CaseMessage => ({ id: n.id, kind: "note", body: n.body, at: n.createdAt, by: n.authorName })),
    ...d.activity.filter((a) => a.kind === "assigned" || a.kind === "status" || a.kind === "escalated").map((a): CaseMessage => ({ id: a.id, kind: "system", body: a.text, at: a.createdAt, by: a.actorName })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

/** Live only: the details behind the first message. null = not available (the plain message is shown instead). */
export async function caseSource(id: string): Promise<CaseSource | null> {
  if (!inboxIsLive()) return null;
  try {
    const j = await call("source", { id });
    if (j.kind !== "enquiry" && j.kind !== "request") return null;
    const any = (v: unknown) => (typeof v === "number" ? String(v) : str(v));
    const r = rec(j.recruitment), t = rec(j.training);
    return {
      kind: j.kind, name: str(j.name), email: str(j.email), phone: str(j.phone), jobTitle: str(j.jobTitle), bestTime: str(j.bestTime), business: str(j.business), outlet: str(j.outlet),
      location: str(j.location), needs: arr(j.needs).map(str).filter(Boolean),
      recruitment: j.recruitment ? { roles: str(r.roles), headcount: any(r.headcount), location: str(r.location), startDate: str(r.startDate) } : null,
      training: j.training ? { topics: str(t.topics), teamSize: any(t.teamSize) } : null, message: str(j.message),
      role: str(j.role), headcount: any(j.headcount), department: str(j.department), startDate: str(j.startDate), reason: str(j.reason), progress: str(j.progress),
      requestId: str(j.requestId), clientId: str(j.clientId), outletId: str(j.outletId),
    };
  } catch {
    return null;
  }
}

/** Every write re-reads afterwards (also after a refusal), so the screen always shows what the server holds. */
async function write(run: () => Promise<unknown>) {
  try {
    await run();
  } finally {
    changed();
  }
}
export const replyCase = (c: CaseRow, body: string, resolve: boolean) =>
  write(async () => {
    if (inboxIsLive()) return call("reply", { id: c.id, revision: c.revision, body, resolve });
    await mockInboxAdapter.reply(c.id, body);
    if (resolve) await mockInboxAdapter.setStatus(c.id, "resolved");
  });
export const noteCase = (c: CaseRow, body: string) => write(() => (inboxIsLive() ? call("note", { id: c.id, revision: c.revision, body }) : mockInboxAdapter.addNote(c.id, body)));
export const assignCase = (c: CaseRow, personId: string | null) => write(() => (inboxIsLive() ? call("assign", { id: c.id, revision: c.revision, personId }) : mockInboxAdapter.assign(c.id, personId)));
export const statusCase = (c: CaseRow, status: Exclude<CaseStatus, "new">, reason = "") =>
  write(() => (inboxIsLive() ? call("status", { id: c.id, revision: c.revision, status, reason }) : mockInboxAdapter.setStatus(c.id, status === "waiting" ? "waiting-on-sender" : status)));
