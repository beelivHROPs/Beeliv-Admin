import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";
import { verifiedClientActor } from "./client-workspace/context";

/**
 * The applicant's saved profile for Admin (whole profile, for an application HR may already see) and for the Client (work
 * fields only, for a candidate shared with them). docs/contracts/applicant-profile-views.sql decides access and which fields
 * the client gets; this layer only proves the session and forwards. Returns {} when there is nothing to show.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rec = Record<string, unknown>;

async function view(app: "admin" | "client", uid: string, sessionId: string, id: string): Promise<Rec> {
  const { data, error } = await adminClient(app).rpc("applicant_profile_view", { p_actor_uid: uid, p_session_id: sessionId, p_app: app, p_id: id });
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Rec) : null;
  if (error) throw new AuthFailure("unavailable", 503);
  if (d?.ok === true) return d.profile && typeof d.profile === "object" && !Array.isArray(d.profile) ? (d.profile as Rec) : {};
  if (d?.reason === "no_access") throw new AuthFailure("no_access", 403);
  if (d?.reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return {};
}

export async function adminApplicantProfile(applicationId: unknown): Promise<Rec> {
  if (typeof applicationId !== "string" || !UUID.test(applicationId)) throw new AuthFailure("invalid_request", 400);
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `applicant-profile:${user.id}`);
  return view("admin", user.id, claims.session_id as string, applicationId.toLowerCase());
}

export async function clientCandidateProfile(candidateId: unknown): Promise<Rec> {
  if (typeof candidateId !== "string" || !UUID.test(candidateId)) throw new AuthFailure("invalid_request", 400);
  const actor = await verifiedClientActor("candidate-profile").catch(() => {
    throw new AuthFailure("unauthenticated", 401);
  });
  return view("client", actor.uid, actor.sessionId, candidateId.toLowerCase());
}
