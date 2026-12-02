import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Calendar plans (docs/contracts/calendar-plans.sql). The plan_* functions are service_role only and re-check the session,
 * permission, client scope, who may see / change a plan, and the revision. This layer verifies the session, bounds the input, forwards.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAIN = ["stale", "invalid_request", "incomplete", "not_found"];
const KINDS = ["meeting", "client_visit", "training", "follow_up", "reminder", "other"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const optUuid = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : uuid(v));
const int = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= 1_000_000 ? (v as number) : bad());
const text = (v: unknown, min: number, max: number): string => (typeof v === "string" && v.trim().length >= min && v.trim().length <= max ? v.trim() : v === undefined && min === 0 ? "" : bad());
const stamp = (v: unknown): string => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : bad());

async function call(fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", write ? "org_write" : "org_read", `plans:${user.id}`);
  const { data, error } = await adminClient("admin").rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

function planInput(raw: unknown): Rec {
  const i = rec(raw) ?? bad();
  const kind = typeof i.kind === "string" && KINDS.includes(i.kind) ? i.kind : bad();
  const people = Array.isArray(i.people) && i.people.length <= 50 ? i.people.map(uuid) : i.people === undefined ? [] : bad();
  return {
    title: text(i.title, 1, 120), kind, start: stamp(i.start), end: stamp(i.end), allDay: i.allDay === true,
    clientId: optUuid(i.clientId), outletId: optUuid(i.outletId), location: text(i.location, 0, 200), notes: text(i.notes, 0, 2000), people,
  };
}

export async function plansAdmin(action: string, input: Rec): Promise<Rec> {
  if (action === "list") {
    const from = stamp(input.from), to = stamp(input.to);
    return call("plan_admin_list", { p_from: from, p_to: to }, false);
  }
  if (action === "save") {
    const id = optUuid(input.id);
    return call("plan_admin_save", { p_id: id, p_revision: id ? int(input.revision) : null, p_input: planInput(input.plan) }, true);
  }
  if (action === "cancel") return call("plan_admin_cancel", { p_id: uuid(input.id), p_revision: int(input.revision) }, true);
  return bad();
}
