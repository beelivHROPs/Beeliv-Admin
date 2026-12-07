import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/** Lists & Rules (docs/contracts/admin-lists.sql). The database checks role, shape and revision; this proves the session. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rec = Record<string, unknown>;

export async function adminLists(action: string, input: Rec): Promise<Rec> {
  if (action !== "get" && action !== "save") throw new AuthFailure("invalid_request", 404);
  if (action === "save") {
    const size = JSON.stringify(input.data ?? null).length;
    if (!input.data || typeof input.data !== "object" || Array.isArray(input.data) || size > 300000 || !Number.isSafeInteger(input.revision)) throw new AuthFailure("invalid_request", 400);
  }
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", action === "save" ? "org_write" : "org_read", `lists:${user.id}`);
  const { data, error } = action === "get"
    ? await adminClient("admin").rpc("admin_lists_get", { p_actor_uid: user.id, p_session_id: claims.session_id })
    : await adminClient("admin").rpc("admin_lists_save", { p_actor_uid: user.id, p_session_id: claims.session_id, p_data: input.data, p_revision: input.revision });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Rec) : {};
  if (d.ok === true) return d;
  if (d.reason === "no_access") throw new AuthFailure("no_access", 403);
  return { ok: false, reason: d.reason === "stale" || d.reason === "invalid_request" ? d.reason : "unavailable" };
}
