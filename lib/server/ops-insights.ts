import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/** Ops Activity, Setup checklist and published agreements (docs/contracts/ops-activity-setup.sql). Read only. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FN = { activity: "ops_activity_list", setup: "ops_setup_status", agreements: "admin_agreements_published", "staff-agreements": "org_staff_agreements", "staff-activity": "org_staff_activity", "staff-personal": "org_staff_personal" } as const;

/** `staffId` only for the staff actions (agreements accepted, history of one staff member; the functions check scope). */
export async function opsInsights(action: string, staffId?: unknown): Promise<Record<string, unknown>> {
  if (!(action in FN)) throw new AuthFailure("invalid_request", 404);
  const forStaff = action.startsWith("staff-");
  if (forStaff && (typeof staffId !== "string" || !UUID.test(staffId))) throw new AuthFailure("invalid_request", 400);
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `ops-insights:${user.id}`);
  const { data, error } = await adminClient("admin").rpc(FN[action as keyof typeof FN], { p_actor_uid: user.id, p_session_id: claims.session_id, ...(forStaff ? { p_staff_id: (staffId as string).toLowerCase() } : {}) });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  if (d.ok === true) return d;
  if (d.reason === "no_access") throw new AuthFailure("no_access", 403);
  if (d.reason === "not_found") throw new AuthFailure("not_found", 404);
  return { ok: false, reason: "unavailable" };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Client page > Performance: the client's monthly ratings of their staff (docs/contracts/client-staff-ratings.sql). Read only. */
export async function clientRatings(clientId: unknown, from: unknown, to: unknown): Promise<Record<string, unknown>> {
  if (typeof clientId !== "string" || !UUID.test(clientId) || typeof from !== "string" || !ISO.test(from) || typeof to !== "string" || !ISO.test(to)) throw new AuthFailure("invalid_request", 400);
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `client-ratings:${user.id}`);
  const { data, error } = await adminClient("admin").rpc("admin_client_staff_ratings", { p_actor_uid: user.id, p_session_id: claims.session_id, p_client_id: clientId.toLowerCase(), p_from: from, p_to: to });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  if (d.ok === true) return d;
  if (d.reason === "no_access") throw new AuthFailure("no_access", 403);
  if (d.reason === "not_found") throw new AuthFailure("not_found", 404);
  return { ok: false, reason: "unavailable" };
}
