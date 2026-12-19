import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Masked sensitive details (bank, NIN, next of kin) of one staff member, for the Admin staff page
 * (docs/contracts/staff-sensitive-admin-masks-2026-12-19.sql). Only the server-built masks leave the
 * database; full values stay encrypted. The database checks the Admin session, rights and client scope.
 */
export type SensitiveMask = { section: "bank" | "nin" | "next_of_kin"; masked: string; updatedAt: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function maskText(section: string, m: Rec | null): string {
  if (!m) return "";
  if (section === "bank") return str(m.maskedAccount) || str(m.masked);
  if (section === "nin") return str(m.masked);
  if (section === "next_of_kin") return [str(m.maskedName), str(m.maskedPhone)].filter(Boolean).join(" · ");
  return "";
}

export async function adminStaffSensitiveMasks(personId: unknown): Promise<SensitiveMask[]> {
  if (typeof personId !== "string" || !UUID.test(personId)) throw new AuthFailure("invalid_request", 400);
  const client = await sessionClient("admin");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `sensitive:${user.id}`);
  const { data, error } = await adminClient("admin").rpc("staff_sensitive_admin_masks", { p_actor_uid: user.id, p_session_id: claims.session_id, p_person_id: personId });
  const d = rec(data);
  if (error || !d) throw new AuthFailure("unavailable", 503);
  if (d.ok !== true) throw new AuthFailure(d.reason === "no_access" ? "no_access" : "unavailable", d.reason === "no_access" ? 403 : 503);
  return (Array.isArray(d.items) ? d.items : []).flatMap((raw) => {
    const r = rec(raw), section = str(r?.section);
    if (section !== "bank" && section !== "nin" && section !== "next_of_kin") return [];
    const masked = maskText(section, rec(r?.mask));
    return masked ? [{ section, masked, updatedAt: str(r?.updatedAt) }] : [];
  });
}
