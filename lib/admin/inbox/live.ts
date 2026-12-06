/**
 * LIVE Inbox adapter. The Inbox sources with a Beeliv backend today are CLIENT STAFF REQUESTS
 * (POST /api/admin/requests/*, docs/contracts/day2-warnings-requests.sql part B), each a "workforce-request" case, and
 * CLIENT SUPPORT MESSAGES (POST /api/admin/support/*, docs/contracts/client-support-messages.sql), each a "client-support"
 * case. Every other source (enquiries, staff support, unmatched email...) has no backend yet and is EMPTY here: never
 * sample data. Email replies, internal notes, assignment and escalation are not served, so those permissions are off and
 * the calls reject plainly. Requests change through `updateWorkforceRequest`; Support messages through `replySupportMessage`.
 * Only relative imports so the mapping is unit-tested offline (tests/day2-staff-requests.test.cjs).
 */
import { RestrictedError } from "../adapter";
import { errorFromReply, networkError } from "../../shared/error-messages";
import { NotFoundError, type InboxAdapter } from "./adapter";
import type {
  InboxActivity, InboxCaseDetail, InboxCaseSummary, InboxList, InboxMessage, InboxPermissions, InboxStatus, SupportMessageInfo, SupportMessageStatus,
  WorkforceRequestHistoryEntry, WorkforceRequestInfo, WorkforceRequestStatus,
} from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown) => (Array.isArray(v) ? v : []);

const STATUSES: readonly WorkforceRequestStatus[] = ["submitted", "under-review", "in-recruitment", "candidates-submitted", "closed"];
/** HR-facing names for a request's status. */
export const REQUEST_STATUS_LABEL: Record<WorkforceRequestStatus, string> = {
  submitted: "Submitted",
  "under-review": "Under review",
  "in-recruitment": "In recruitment",
  "candidates-submitted": "Candidates submitted",
  closed: "Closed",
};
/** The Inbox's own status for the list chip and filter: new until someone picks it up, resolved once closed. */
const INBOX_STATUS: Record<WorkforceRequestStatus, InboxStatus> = {
  submitted: "new", "under-review": "open", "in-recruitment": "open", "candidates-submitted": "open", closed: "resolved",
};
const NO_PERMISSIONS: InboxPermissions = { canAssign: false, canReply: false, canAddNote: false, canChangeStatus: false, canEscalate: false };

const statusOf = (v: unknown): WorkforceRequestStatus | null => STATUSES.find((s) => s === v) ?? null;

function history(raw: unknown): WorkforceRequestHistoryEntry | null {
  const h = rec(raw);
  const action = h ? (["submitted", "status_changed", "message"] as const).find((a) => a === h.action) : undefined;
  if (!h || !action || !str(h.at)) return null;
  return { action, from: statusOf(h.from), to: statusOf(h.to), note: str(h.note) || null, at: str(h.at), by: str(h.by) };
}

/** One server item -> the request facts the drawer shows; null when malformed. */
export function toRequestInfo(raw: unknown, canManage: boolean): WorkforceRequestInfo | null {
  const r = rec(raw);
  const status = r ? statusOf(r.status) : null;
  if (!r || !status || !str(r.id)) return null;
  return {
    requestId: str(r.id), clientId: str(r.clientId), outletId: str(r.outletId), revision: Number.isSafeInteger(r.revision) ? (r.revision as number) : 1, status, requestedBy: str(r.requestedBy),
    clientName: str(r.clientName), outletName: str(r.outletName), role: str(r.role), department: str(r.department), count: Number(r.count) || 0,
    resumptionDate: str(r.resumptionDate), reason: str(r.reason), notes: str(r.notes), message: str(r.message) || null,
    history: arr(r.history).map(history).filter((x): x is WorkforceRequestHistoryEntry => !!x), canManage,
  };
}

/** One server item -> an Inbox case (summary + detail). The case id IS the request id. */
export function toInboxCase(raw: unknown, canManage: boolean): InboxCaseDetail | null {
  const info = toRequestInfo(raw, canManage);
  const r = rec(raw);
  if (!info || !r) return null;
  const submittedAt = str(r.submittedAt), updatedAt = str(r.updatedAt) || submittedAt;
  const subject = `${info.role} x ${info.count}${info.outletName ? ` - ${info.outletName}` : ""}`;
  const asked = `Request for ${info.count} ${info.role} at ${info.outletName || "their outlet"}, starting ${info.resumptionDate}.`;
  // The thread: the client's request, then every message Beeliv sent the client (shown to them in their app, not emailed).
  const messages: InboxMessage[] = [
    { id: `${info.requestId}:request`, direction: "inbound", authorName: info.requestedBy || info.clientName, body: info.notes ? `${asked}\n\n${info.notes}` : asked, createdAt: submittedAt, attachments: [] },
    ...info.history.flatMap((h, i): InboxMessage[] => (h.note ? [{ id: `${info.requestId}:m${i}`, direction: "outbound", authorName: h.by, body: h.note, createdAt: h.at, attachments: [] }] : [])),
  ];
  const activity: InboxActivity[] = info.history.map((h, i) => ({
    id: `${info.requestId}:a${i}`,
    kind: h.action === "submitted" ? "created" : h.action === "message" ? "reply" : "status",
    text: h.action === "submitted" ? "Request submitted" : h.action === "message" ? "Message sent to the client" : `Status changed to ${h.to ? REQUEST_STATUS_LABEL[h.to] : "unknown"}`,
    actorName: h.by,
    createdAt: h.at,
  }));
  const last = messages[messages.length - 1];
  return {
    id: info.requestId,
    reference: str(r.reference),
    subject,
    preview: info.reason || asked,
    category: "workforce-request",
    status: INBOX_STATUS[info.status],
    sender: { name: info.requestedBy || info.clientName, kind: "client", organisation: info.clientName || undefined },
    assignedTo: null,
    lastActivityAt: updatedAt,
    attachmentCount: 0,
    unread: false,
    unreadCount: 0,
    lastFromUs: last.direction === "outbound",
    needsAction: info.status === "submitted",
    createdAt: submittedAt,
    related: null,
    messages,
    notes: [],
    activity,
    replyRoute: { mode: "none", reason: "in-app-only" },
    workforceRequest: info,
  };
}

/* ------------------------------------------------ client Support messages ------------------------------------------------ */

const SUPPORT_STATUSES: readonly SupportMessageStatus[] = ["open", "answered", "closed"];
/** HR-facing names for a Support message's status. */
export const SUPPORT_STATUS_LABEL: Record<SupportMessageStatus, string> = { open: "Open", answered: "Answered", closed: "Closed" };
/** New until someone replies, waiting on the client once answered, resolved once closed. */
const SUPPORT_INBOX_STATUS: Record<SupportMessageStatus, InboxStatus> = { open: "new", answered: "waiting-on-sender", closed: "resolved" };

/** One server Support item -> an Inbox case (summary + detail). The case id IS the message id. */
export function toSupportCase(raw: unknown, canManage: boolean): InboxCaseDetail | null {
  const r = rec(raw);
  const status = r ? SUPPORT_STATUSES.find((s) => s === r.status) : undefined;
  if (!r || !status || !str(r.id)) return null;
  const info: SupportMessageInfo = {
    messageId: str(r.id), revision: Number.isSafeInteger(r.revision) ? (r.revision as number) : 1, status, topic: str(r.topic) || "Support message",
    sender: str(r.sender), clientName: str(r.clientName), outletName: str(r.outletName), canManage,
  };
  const sentAt = str(r.sentAt), updatedAt = str(r.updatedAt) || sentAt;
  const who = info.sender || info.clientName || "Client user";
  const replies = arr(r.replies).flatMap((x): { body: string; at: string; by: string }[] => {
    const p = rec(x);
    return p && str(p.body) && str(p.at) ? [{ body: str(p.body), at: str(p.at), by: str(p.by) || "Beeliv team" }] : [];
  });
  // The thread: the client's message, then every reply Beeliv sent (shown to them in their app, not emailed).
  const messages: InboxMessage[] = [
    { id: `${info.messageId}:message`, direction: "inbound", authorName: who, body: str(r.message), createdAt: sentAt, attachments: [] },
    ...replies.map((p, i): InboxMessage => ({ id: `${info.messageId}:r${i}`, direction: "outbound", authorName: p.by, body: p.body, createdAt: p.at, attachments: [] })),
  ];
  const activity: InboxActivity[] = [
    { id: `${info.messageId}:a`, kind: "created", text: "Message sent", actorName: who, createdAt: sentAt },
    ...replies.map((p, i): InboxActivity => ({ id: `${info.messageId}:a${i}`, kind: "reply", text: "Reply sent to the client", actorName: p.by, createdAt: p.at })),
    ...(status === "closed" ? [{ id: `${info.messageId}:closed`, kind: "status" as const, text: "Marked done", actorName: "Beeliv team", createdAt: updatedAt }] : []),
  ];
  const last = messages[messages.length - 1];
  return {
    id: info.messageId,
    reference: str(r.reference),
    subject: `${info.topic}${info.outletName ? ` - ${info.outletName}` : ""}`,
    // The list row shows the sender and this line, so it leads with the topic and the reference.
    preview: `${info.topic}${str(r.reference) ? ` · ${str(r.reference)}` : ""} - ${str(r.message).split("\n")[0].slice(0, 200)}`,
    category: "client-support",
    status: SUPPORT_INBOX_STATUS[status],
    sender: { name: who, kind: "client", organisation: info.clientName || undefined },
    assignedTo: null,
    lastActivityAt: updatedAt,
    attachmentCount: 0,
    unread: false,
    unreadCount: 0,
    lastFromUs: last.direction === "outbound",
    needsAction: status === "open",
    createdAt: sentAt,
    related: null,
    messages,
    notes: [],
    activity,
    replyRoute: { mode: "none", reason: "in-app-only" },
    supportMessage: info,
  };
}

const REASON: Record<string, string> = {
  stale: "Someone changed this request. It has been reloaded; check it and try again.",
  invalid_transition: "A closed request can't be reopened.",
  invalid_request: "Choose a different status or add a message.",
};
const SUPPORT_REASON: Record<string, string> = {
  stale: "This changed since you opened it. Reload and try again.",
  invalid_transition: "This message is closed, so it can't be answered here.",
  invalid_request: "Write a reply of up to 1,000 characters.",
};

async function call(action: string, body: Rec, source: "requests" | "support" = "requests"): Promise<Rec> {
  const res = await fetch(`/api/admin/${source}/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => { throw networkError(); });
  const j = rec(await res.json().catch(() => null));
  if (j?.ok === true) return j;
  const reason = str(j?.reason);
  if (reason === "no_access" || reason === "unauthenticated" || reason === "forbidden" || reason === "mfa_required") throw new RestrictedError();
  // Inbox-specific wording first, then the shared explanation (lib/shared/error-messages.ts).
  throw errorFromReply(j, undefined, { ...(source === "support" ? SUPPORT_REASON : REASON), unavailable: "This could not be completed. Please try again." });
}

const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};
let cache: { at: number; p: Promise<{ cases: InboxCaseDetail[]; canManage: boolean }> } | null = null;
const TTL_MS = 5_000;

function load(force = false) {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.p;
  // Staff requests drive the Inbox. Support messages are added when they load; a support hiccup never hides requests.
  const p = Promise.all([call("list", {}), call("list", {}, "support").catch((): Rec => ({ items: [], canManage: false }))]).then(([j, sj]) => {
    const canManage = j.canManage === true;
    const supportManage = sj.canManage === true;
    const cases = [
      ...arr(j.items).map((x) => toInboxCase(x, canManage)),
      ...arr(sj.items).map((x) => toSupportCase(x, supportManage)),
    ].filter((x): x is InboxCaseDetail => !!x);
    cases.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
    return { cases, canManage };
  });
  const entry = { at: Date.now(), p };
  cache = entry;
  p.catch(() => {
    if (cache === entry) cache = null;
  });
  return p;
}

const summary = (d: InboxCaseDetail): InboxCaseSummary => ({
  id: d.id, reference: d.reference, subject: d.subject, preview: d.preview, category: d.category, status: d.status, sender: d.sender,
  assignedTo: d.assignedTo, lastActivityAt: d.lastActivityAt, attachmentCount: d.attachmentCount, unread: d.unread, unreadCount: d.unreadCount,
  lastFromUs: d.lastFromUs, needsAction: d.needsAction,
});
const NOT_SERVED = "This isn't available for staff requests.";
const notServed = async (): Promise<never> => {
  throw new Error(NOT_SERVED);
};

export const liveInboxAdapter: InboxAdapter = {
  subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  async getList(): Promise<InboxList> {
    const { cases } = await load();
    return { role: "hrManager", me: { id: "", name: "" }, permissions: NO_PERMISSIONS, assignees: [], cases: cases.map(summary) };
  },
  async getCase(id) {
    const { cases } = await load();
    const detail = cases.find((c) => c.id === id);
    if (!detail) throw new NotFoundError();
    return { permissions: NO_PERMISSIONS, assignees: [], detail };
  },
  reply: notServed,
  addNote: notServed,
  assign: notServed,
  setStatus: notServed,
  escalate: notServed,
  markRead: async () => undefined,
  retryDelivery: notServed,
  checkDelivery: notServed,
  // No unmatched-email backend yet: empty, never sample.
  listNeedsHome: async () => [],
  searchCasesForPicker: async () => [],
  assignNeedsHome: notServed,
  dismissNeedsHome: notServed,
  async updateWorkforceRequest(caseId, status, message) {
    const { cases } = await load();
    const info = cases.find((c) => c.id === caseId)?.workforceRequest;
    if (!info) throw new NotFoundError();
    try {
      await call("update", { requestId: info.requestId, expectedRevision: info.revision, status, message: message.trim() || null });
    } finally {
      // Success or refusal (e.g. stale): reload so the drawer shows what the server now holds.
      cache = null;
      changed();
    }
  },
  async replySupportMessage(caseId, body, close) {
    const { cases } = await load();
    const info = cases.find((c) => c.id === caseId)?.supportMessage;
    if (!info) throw new NotFoundError();
    try {
      await call("reply", { messageId: info.messageId, expectedRevision: info.revision, body: body.trim(), close }, "support");
    } finally {
      // Success or refusal (e.g. stale): reload so the case shows what the server now holds.
      cache = null;
      changed();
    }
  },
};

/** Tests only. */
export function resetLiveInbox() {
  cache = null;
}
