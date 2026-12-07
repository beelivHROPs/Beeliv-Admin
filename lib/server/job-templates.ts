import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/** Job templates (docs/contracts/job-templates.sql). The database checks role, shape, names and revision; this proves the session. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = ["create", "update", "duplicate", "archive", "restore"];
type Rec = Record<string, unknown>;

export async function jobTemplates(action: string, input: Rec): Promise<Rec> {
  if (action !== "list" && action !== "write") throw new AuthFailure("invalid_request", 404);
  let args: Rec = {};
  if (action === "write") {
    const op = typeof input.op === "string" && ACTIONS.includes(input.op) ? input.op : null;
    const id = input.id === null || input.id === undefined ? null : typeof input.id === "string" && UUID.test(input.id) ? input.id.toLowerCase() : undefined;
    const rev = input.revision === null || input.revision === undefined ? null : Number.isSafeInteger(input.revision) ? input.revision : undefined;
    const body = input.input === null || input.input === undefined ? null : input.input;
    if (!op || id === undefined || rev === undefined || (op !== "create" && !id) || JSON.stringify(body ?? null).length > 70000 || (body !== null && (typeof body !== "object" || Array.isArray(body)))) throw new AuthFailure("invalid_request", 400);
    args = { p_action: op, p_id: id, p_revision: rev, p_input: body };
  }
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", action === "write" ? "org_write" : "org_read", `job-templates:${user.id}`);
  const { data, error } = await adminClient("admin").rpc(action === "list" ? "job_template_list" : "job_template_write", { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Rec) : {};
  if (d.ok === true) return d;
  if (d.reason === "no_access") throw new AuthFailure("no_access", 403);
  return { ok: false, reason: ["stale", "invalid_request", "not_found", "name_taken"].includes(String(d.reason)) ? d.reason : "unavailable" };
}
