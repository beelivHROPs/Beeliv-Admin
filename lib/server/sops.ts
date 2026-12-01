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
const PLAIN = ["stale", "invalid_request", "incomplete", "invalid_transition", "not_found", "open_first"];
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
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

function content(v: unknown): Rec {
  const p = rec(v) ?? bad();
  const a = rec(p.audience) ?? bad();
  const link = text(p.link, 10, 600);
  if (!/^https:\/\/\S+$/.test(link)) bad();
  return {
    title: text(p.title, 1, 120), category: text(p.category, 1, 60), summary: text(p.summary ?? "", 0, 600), department: text(p.department ?? "", 0, 80), required: p.required === true,
    minutes: p.minutes == null ? null : int(p.minutes, 9999), effectiveDate: day(p.effectiveDate), dueDate: day(p.dueDate), link, linkKind: p.linkKind === "video" ? "video" : "document",
    audience: { allStaff: a.allStaff === true, clientIds: list(a.clientIds, true), outletIds: list(a.outletIds, true), roleIds: list(a.roleIds, false), departmentIds: list(a.departmentIds, false) },
  };
}

export async function sopsAdmin(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("admin", "sop_admin_list", {}, false);
    case "get": return call("admin", "sop_admin_get", { p_id: uuid(input.id) }, false);
    case "save": return call("admin", "sop_admin_save", { p_id: input.id == null ? null : uuid(input.id), p_revision: input.id == null ? null : int(input.revision, 1_000_000), p: content(input.content), p_publish: input.publish === true }, true);
    case "action": {
      const a = (["publish", "unpublish", "archive", "restore"] as const).find((x) => x === input.action) ?? bad();
      return call("admin", "sop_admin_action", { p_id: uuid(input.id), p_revision: int(input.revision, 1_000_000), p_action: a }, true);
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}

export async function sopsStaff(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("talent", "sop_staff_list", {}, false);
    case "open":
    case "sign": return call("talent", "sop_staff_mark", { p_id: uuid(input.id), p_version: int(input.version, 10_000), p_sign: action === "sign" }, true);
    default: throw new AuthFailure("invalid_request", 404);
  }
}
