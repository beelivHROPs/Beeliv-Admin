/**
 * LIVE SOPs (POST /api/admin/sops/*, docs/contracts/sops.sql). An SOP is a PDF (uploaded or a link), a video link,
 * or both (lead 2026-12-01); no sections. Training and Agreements have no backend yet, so their tabs are empty and nothing can be created there.
 * Reshapes the server's answers only; permission, scope, versions and audience are decided by the database.
 */
import { errorFromReply, networkError } from "../../shared/error-messages";
import { RestrictedError } from "../adapter";
import type { AdapterEvent } from "../adapter";
import type { ContentAdapter } from "./adapter";
import { type ContentAction, type ContentConfig, type ContentDetail, type ContentInput, type ContentPage, type ContentRow, type ContentStatus, ContentValidationError } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown) => arr(v).map(str).filter(Boolean);
const CATEGORIES = ["Safety", "Hygiene", "Service", "Kitchen", "Bar", "Front office", "Cash and payments", "Policy", "Other"];

const listeners = new Set<(e: AdapterEvent) => void>();
const changed = () => listeners.forEach((l) => l("reset"));
/** The revision each SOP was read at; every write sends it, so two people can never overwrite each other. */
const revisions = new Map<string, number>();

const REASON: Record<string, string> = {
  stale: "Someone changed this SOP. Reload the page and try again.",
  incomplete: "Add the effective date and who it is for before publishing.",
  file_missing: "The PDF didn't upload properly. Please choose it again (a normal PDF, up to 10 MB).",
  invalid_request: "Check the details. The link must start with https://.",
  invalid_transition: "That isn't possible in its current state. Reload the page.",
  not_found: "We can't find that SOP. It may have been removed.",
  acknowledged: "Staff have confirmed reading this SOP, so it can be archived but not deleted.",
};

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/sops/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "forbidden", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw errorFromReply(j, undefined, { ...REASON, unavailable: "This could not be completed. Please try again." });
}

type Clients = ContentConfig["clients"];
let clients: Clients = [];
function audienceLabel(a: Rec): string {
  if (a.allStaff === true) return "All staff";
  const names = [
    ...strs(a.clientIds).map((id) => clients.find((c) => c.id === id)?.name ?? "A client"),
    ...strs(a.outletIds).map((id) => clients.flatMap((c) => c.outlets).find((o) => o.id === id)?.name ?? "An outlet"),
    ...strs(a.roleIds), ...strs(a.departmentIds),
  ];
  // A client and its outlet often share a name: show each name once.
  return names.length ? [...new Set(names)].join(", ") : "No audience set";
}

function toRow(raw: unknown): ContentRow {
  const i = rec(raw), c = rec(i.counts);
  const status = (["draft", "published", "archived"] as const).find((s) => s === i.status) ?? "draft";
  const v = num(i.version), live = i.liveVersion === null ? null : num(i.liveVersion);
  revisions.set(str(i.id), num(i.revision));
  return {
    id: str(i.id), kind: "sop", title: str(i.title), category: str(i.category), version: `v${v}`, liveVersion: live !== null && live !== v ? `v${live}` : null, status, audienceLabel: audienceLabel(rec(i.audience)),
    required: i.required === true, effectiveDate: str(i.effectiveDate), dueDate: str(i.dueDate), updatedAt: str(i.updatedAt),
    counts: { assigned: num(c.assigned), done: num(c.done), inProgress: num(c.inProgress), overdue: num(c.overdue), reaccept: 0 },
    hasPdf: i.linkKind === "document", hasVideo: i.linkKind === "video" || !!str(i.video),
  };
}

function toDetail(raw: unknown, canManage: boolean): ContentDetail {
  const i = rec(raw), a = rec(i.audience), row = toRow(raw);
  const draftWaiting = row.status === "draft" || row.liveVersion !== null;
  const actions: ContentAction[] = row.status === "archived" ? ["restore"] : [...(draftWaiting ? (["publish"] as const) : []), ...(row.status === "published" ? (["unpublish"] as const) : []), "archive"];
  const link = str(i.link);
  const ACT: Record<string, string> = { created: "Created", edited: "Edited", published: "Published", unpublished: "Unpublished", archived: "Archived", restored: "Restored as a draft" };
  return {
    ...row, summary: str(i.summary), departmentId: str(i.department), trainingType: "document", durationMinutes: typeof i.minutes === "number" ? i.minutes : null, sections: [],
    pdf: i.linkKind === "document" ? { fileName: str(i.fileName) || "Document", sizeBytes: 0, url: link, ...(str(i.fileUrl) ? { openUrl: str(i.fileUrl) } : {}) } : null,
    video: i.linkKind === "video" ? { mode: "link", url: link } : str(i.video) ? { mode: "link", url: str(i.video) } : null,
    audience: { allStaff: a.allStaff === true, clientIds: strs(a.clientIds), outletIds: strs(a.outletIds), roleIds: strs(a.roleIds), departmentIds: strs(a.departmentIds) },
    versions: arr(i.versions).map((x) => { const v = rec(x); return { version: `v${num(v.version)}`, state: (["live", "draft", "superseded"] as const).find((s) => s === v.state) ?? "superseded", at: str(v.at), by: str(v.by) || "Beeliv", note: "" }; }),
    activity: arr(i.activity).map((x) => { const e = rec(x); return { id: str(e.id), at: str(e.at), actor: str(e.actor) || "Beeliv", action: `${ACT[str(e.action)] ?? "Changed"} (v${num(e.version)})`, from: null, to: null }; }),
    assignees: arr(i.people).map((x) => {
      const p = rec(x);
      const done = row.required ? str(p.signedAt) : str(p.readAt);
      return { id: str(p.id), staffId: str(p.reference), name: str(p.name), role: str(p.role), placement: str(p.placement), status: (["assigned", "in-progress", "completed", "overdue"] as const).find((s) => s === p.status) ?? "assigned", dueDate: str(i.liveDueDate), doneAt: done || null, doneVersion: done ? `v${num(i.liveVersion)}` : null };
    }),
    allowedActions: canManage ? actions : [], canEdit: canManage && row.status !== "archived", canDelete: canManage && i.canDelete === true,
  };
}

async function load() {
  const j = await call("list", {});
  clients = arr(j.clients).map((c) => ({ id: str(rec(c).id), name: str(rec(c).name), outlets: arr(rec(c).outlets).map((o) => ({ id: str(rec(o).id), name: str(rec(o).name) })) }));
  return { rows: arr(j.items).map(toRow), canManage: j.canManage === true, roles: strs(j.roles), departments: strs(j.departments) };
}

function body(i: ContentInput): Rec {
  const video = i.video?.mode === "link" ? i.video.url.trim() : "";
  const link = i.pdf?.url?.trim() || video;
  if (!/^https:\/\/\S+$/.test(link)) throw new ContentValidationError({ pdf: "Add the link to the document or video. It must start with https://." });
  return {
    title: i.title.trim(), category: i.category, summary: i.summary.trim(), department: i.departmentId, required: i.required, minutes: /^[1-9]\d{0,3}$/.test(i.durationMinutes.trim()) ? Number(i.durationMinutes) : null,
    effectiveDate: i.effectiveDate || null, dueDate: i.dueDate || null, link, linkKind: i.pdf?.url?.trim() ? "document" : "video", video: i.pdf?.url?.trim() && video ? video : null, audience: i.audience,
  };
}

async function write(action: string, payload: Rec): Promise<ContentDetail> {
  try {
    const j = await call(action, payload);
    return toDetail(j.item, j.canManage === true);
  } finally {
    changed(); // also after a refusal, so the screen shows what the server holds
  }
}

/** Deletes an SOP for good (live only). The database refuses one that staff have acknowledged. */
export async function deleteSop(id: string): Promise<void> {
  try {
    await call("delete", { id, revision: revisions.get(id) });
    revisions.delete(id);
  } finally {
    changed();
  }
}

/** Uploads one PDF straight to private storage. Returns what the form keeps as the SOP's document. */
export async function uploadSopPdf(file: File): Promise<{ url: string; fileName: string }> {
  const invalid = (text: string) => new ContentValidationError({ pdf: text });
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) throw invalid("Choose a PDF file.");
  if (file.size > 10_485_760) throw invalid("That PDF is larger than 10 MB.");
  if (file.size < 100) throw invalid("That file is empty.");
  const name = file.name.slice(-160);
  const r = await call("upload", { name, bytes: file.size });
  const put = await fetch(str(r.uploadUrl), { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: file }).catch(() => null);
  if (!put?.ok) throw invalid("The upload didn't finish. Check your connection and try again.");
  const done = await call("uploaded", { id: str(r.id) });
  return { url: str(done.link), fileName: str(done.name) || name };
}

const EMPTY = { all: 0, draft: 0, published: 0, archived: 0 };
export const liveContentAdapter: ContentAdapter = {
  subscribe(l) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  async getConfig(): Promise<ContentConfig> {
    const d = await load();
    const named = (x: string) => ({ id: x, name: x });
    return { categories: { sop: CATEGORIES, training: [], agreement: [] }, departments: d.departments.map(named), clients, roles: d.roles.map(named), trainingTypes: [], canCreate: d.canManage };
  },
  async list(q): Promise<ContentPage> {
    const d = await load();
    if (q.kind !== "sop") return { rows: [], total: 0, statusCounts: EMPTY, kindCounts: { sop: d.rows.length, training: 0, agreement: 0 }, facets: { categories: [] }, workspaceEmpty: true, canCreate: false };
    const needle = q.search.trim().toLowerCase();
    const found = d.rows.filter((r) => (!q.category || r.category === q.category) && (!needle || `${r.title} ${r.category} ${r.audienceLabel}`.toLowerCase().includes(needle)));
    const rows = found.filter((r) => !q.status || r.status === q.status);
    const n = (s: ContentStatus) => found.filter((r) => r.status === s).length;
    return {
      rows: rows.slice(0, q.limit), total: rows.length, statusCounts: { all: found.length, draft: n("draft"), published: n("published"), archived: n("archived") },
      kindCounts: { sop: d.rows.length, training: 0, agreement: 0 }, facets: { categories: [...new Set(d.rows.map((r) => r.category))].sort() }, workspaceEmpty: d.rows.length === 0, canCreate: d.canManage,
    };
  },
  async get(id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    if (!clients.length) await load();
    try {
      const j = await call("get", { id });
      return toDetail(j.item, j.canManage === true);
    } catch (e) {
      if ((e as { code?: string }).code === "not_found") return null;
      throw e;
    }
  },
  create: async (i, intent) => write("save", { content: body(i), publish: intent === "publish" }),
  update: async (id, i, intent) => write("save", { id, revision: revisions.get(id), content: body(i), publish: intent === "publish" }),
  perform: async (id, i) => write("action", { id, revision: revisions.get(id), action: i.action }),
};
