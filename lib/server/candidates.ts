import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Candidates Beeliv shares with a client (docs/contracts/client-recruitment.sql). The database re-checks the session, the
 * agreements, the scope and every rule; this verifies the session, bounds the input, and forwards.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAIN = ["invalid_request", "invalid_transition", "not_found"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const text = (v: unknown, min: number, max: number): string => (typeof v === "string" && v.trim().length >= min && v.trim().length <= max ? v.trim() : bad());

async function call(app: "admin" | "client", fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth(app, write ? "org_write" : "org_read", `candidates:${user.id}`);
  const { data, error } = await adminClient(app).rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

export async function candidatesAdmin(action: string, input: Rec): Promise<Rec> {
  // Every candidate shared with a client, for the Client review list (docs/contracts/candidate-admin-list.sql).
  if (action === "list") return call("admin", "candidate_admin_list", {}, false);
  const p_application = uuid(input.applicationId);
  switch (action) {
    case "get": return call("admin", "candidate_admin_get", { p_application }, false);
    case "share": return call("admin", "candidate_admin_share", { p_application, p_profile: text(input.profile, 1, 1500), p_interview: text(input.interview ?? "", 0, 1500) }, true);
    case "withdraw": return call("admin", "candidate_admin_withdraw", { p_application }, true);
    default: throw new AuthFailure("invalid_request", 404);
  }
}

export async function candidatesClient(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("client", "candidate_client_list", {}, false);
    case "feedback": {
      const f = input.feedback == null ? null : ((["interested", "not-suitable", "interview-requested"] as const).find((x) => x === input.feedback) ?? bad());
      return call("client", "candidate_client_feedback", { p_id: uuid(input.id), p_feedback: f, p_comment: input.comment ? text(input.comment, 1, 500) : null }, true);
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}
