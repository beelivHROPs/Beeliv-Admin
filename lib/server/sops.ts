import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * SOPs (docs/contracts/sops.sql). The sop_* functions are service_role only and re-check the session, permission, scope,
 * revision and audience. This layer verifies the session, bounds the input before any sign-in work, and forwards.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PLAIN = ["stale", "invalid_request", "incomplete", "invalid_transition", "not_found", "open_first", "file_missing"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const int = (v: unknown, max: number): number => (Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : bad());
const text = (v: unknown, min: number, max: number): string => (typeof v === "string" && v.trim().length >= min && v.trim().length <= max ? v.trim() : bad());
const day = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : typeof v === "string" && DAY.test(v) ? v : bad());
const list = (v: unknown, ids: boolean): string[] => (Array.isArray(v) && v.length <= 100 && v.every((x) => typeof x === "string" && x.length >= 1 && x.length <= 80 && (!ids || UUID.test(x))) ? (v as string[]) : bad());

async function call(app: "admin" | "talent", fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth(app, app === "admin" ? (write ? "org_write" : "org_read") : write ? "staff_enroll_write" : "staff_enroll_read", `sops:${user.id}`);
  const { data, error } = await adminClient(app).rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

/* Uploaded PDFs (docs/contracts/sop-files.sql): kept in a private bucket and named inside `link` by an internal address that
   opens nowhere. People only ever receive a short-lived private link, and only for an SOP the database already gave them. */
const FILE = /^https:\/\/sop-file\.beeliv\.invalid\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.pdf$/;
const MAX_BYTES = 10_485_760;
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bucket = (app: "admin" | "talent") => adminClient(app).storage.from("sop-files");

/** Replaces an internal file address with a private link that works for two hours. Any other link is returned unchanged. */
async function openable(app: "admin" | "talent", link: unknown): Promise<string> {
  const value = typeof link === "string" ? link : "";
  const m = FILE.exec(value);
  if (!m) return value;
  const { data, error } = await bucket(app).createSignedUrl(`${m[1]}.pdf`, 7200);
  return error || !data?.signedUrl ? "" : data.signedUrl;
}
async function forStaff(raw: unknown): Promise<Rec> {
  const i = rec(raw) ?? {};
  const file = typeof i.url === "string" && FILE.test(i.url);
  return { ...i, url: await openable("talent", i.url), file };
}

/** The stored object must be the declared size and a plain PDF: no scripts and nothing that launches a program. */
async function checkedPdf(id: string): Promise<number | null> {
  const { data, error } = await bucket("admin").download(`${id}.pdf`);
  if (error || !data || data.size < 100 || data.size > MAX_BYTES) return null;
  const text = Buffer.from(await data.arrayBuffer()).toString("latin1");
  return text.startsWith("%PDF-") && text.slice(-2048).includes("%%EOF") && !/\/(JavaScript|JS|Launch)\b/.test(text) ? data.size : null;
}

function httpsLink(v: unknown): string {
  const link = text(v, 10, 600);
  return /^https:\/\/\S+$/.test(link) ? link : bad();
}

function content(v: unknown): Rec {
  const p = rec(v) ?? bad();
  const a = rec(p.audience) ?? bad();
  const link = text(p.link, 10, 600);
  if (!/^https:\/\/\S+$/.test(link)) bad();
  return {
    title: text(p.title, 1, 120), category: text(p.category, 1, 60), summary: text(p.summary ?? "", 0, 600), department: text(p.department ?? "", 0, 80), required: p.required === true,
    minutes: p.minutes == null ? null : int(p.minutes, 9999), effectiveDate: day(p.effectiveDate), dueDate: day(p.dueDate), link, linkKind: p.linkKind === "video" ? "video" : "document",
    video: p.video == null || p.video === "" ? null : httpsLink(p.video),
    audience: { allStaff: a.allStaff === true, clientIds: list(a.clientIds, true), outletIds: list(a.outletIds, true), roleIds: list(a.roleIds, false), departmentIds: list(a.departmentIds, false) },
  };
}

export async function sopsAdmin(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("admin", "sop_admin_list", {}, false);
    case "get": {
      const d = await call("admin", "sop_admin_get", { p_id: uuid(input.id) }, false);
      const item = rec(d.item);
      return item && typeof item.link === "string" && FILE.test(item.link) ? { ...d, item: { ...item, fileUrl: await openable("admin", item.link) } } : d;
    }
    case "upload": {
      const bytes = int(input.bytes, MAX_BYTES);
      const d = await call("admin", "sop_file_reserve", { p_name: text(input.name, 1, 160), p_bytes: bytes }, true);
      if (d.ok !== true) return d;
      const { data, error } = await bucket("admin").createSignedUploadUrl(`${uuid(d.id)}.pdf`);
      if (error || !data?.signedUrl) throw new AuthFailure("unavailable", 503);
      return { ok: true, id: d.id, uploadUrl: data.signedUrl };
    }
    case "uploaded": {
      const id = uuid(input.id);
      // Signed in with sop.manage before anything is read from storage (the list call re-checks the session and permission).
      const who = await call("admin", "sop_admin_list", {}, false);
      if (who.canManage !== true) throw new AuthFailure("no_access", 403);
      const bytes = await checkedPdf(id);
      if (bytes === null) return { ok: false, reason: "file_missing" };
      return call("admin", "sop_file_ready", { p_id: id, p_bytes: bytes }, true);
    }
    case "save": return call("admin", "sop_admin_save", { p_id: input.id == null ? null : uuid(input.id), p_revision: input.id == null ? null : int(input.revision, 1_000_000), p: content(input.content), p_publish: input.publish === true }, true);
    case "action": {
      const a = (["publish", "unpublish", "archive", "restore"] as const).find((x) => x === input.action) ?? bad();
      return call("admin", "sop_admin_action", { p_id: uuid(input.id), p_revision: int(input.revision, 1_000_000), p_action: a }, true);
    }
    case "delete": {
      // The database decides (sop.manage, never acknowledged by staff) and returns the PDFs no other SOP uses.
      const d = await call("admin", "sop_admin_delete", { p_id: uuid(input.id), p_revision: int(input.revision, 1_000_000) }, true);
      if (d.ok !== true) return d;
      const files = (Array.isArray(d.files) ? d.files : []).filter((f): f is string => typeof f === "string" && FILE_ID.test(f));
      // The SOP is already gone; a PDF left behind is unreachable (no link points to it), so a failed removal is not an error.
      if (files.length) await bucket("admin").remove(files.map((f) => `${f}.pdf`)).catch(() => undefined);
      return { ok: true };
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}

export async function sopsStaff(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": {
      const d = await call("talent", "sop_staff_list", {}, false);
      return Array.isArray(d.items) ? { ...d, items: await Promise.all(d.items.map(forStaff)) } : d;
    }
    case "open":
    case "sign": {
      const d = await call("talent", "sop_staff_mark", { p_id: uuid(input.id), p_version: int(input.version, 10_000), p_sign: action === "sign" }, true);
      return d.ok === true ? { ...d, item: await forStaff(d.item) } : d;
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}
