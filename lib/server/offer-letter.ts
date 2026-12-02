import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Offer letter (docs/contracts/offer-letter.sql). The offer_letter_* functions are service_role only and re-check the
 * session, permission, client scope, offer state and revision. This layer verifies the session, bounds the input, forwards.
 * A drawn signature is a small PNG data URL; the JSON body limit (24 KB) keeps it small, the database caps it again.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const PLAIN = ["stale", "invalid_request", "not_found", "locked", "no_signature"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const rev0 = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000 ? (v as number) : bad());
const text = (v: unknown, max: number): string => (v === undefined || v === null ? "" : typeof v === "string" && v.trim().length <= max ? v.trim() : bad());

type Who = { app: "admin" | "talent"; uid: string; sessionId: string };
async function who(app: "admin" | "talent", write: boolean): Promise<Who> {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth(app, app === "admin" ? (write ? "org_write" : "org_read") : write ? "staff_enroll_write" : "staff_enroll_read", `letter:${user.id}`);
  return { app, uid: user.id, sessionId: claims.session_id as string };
}
async function rpc(w: Who, fn: string, args: Rec): Promise<Rec> {
  const { data, error } = await adminClient(w.app).rpc(fn, { p_actor_uid: w.uid, p_session_id: w.sessionId, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

export async function offerLetterAdmin(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "me": return rpc(await who("admin", false), "offer_letter_admin_me", {});
    case "get": return rpc(await who("admin", false), "offer_letter_admin_get", { p_offer: uuid(input.offerId) });
    case "signature": {
      const image = input.image === null || input.image === "" ? "" : typeof input.image === "string" && input.image.length <= 22_000 && PNG.test(input.image) ? input.image : bad();
      return rpc(await who("admin", true), "offer_letter_signature_save", { p_image: image });
    }
    case "settings": return rpc(await who("admin", true), "offer_letter_settings_save", { p_revision: rev0(input.revision), p_address: text(input.address, 300), p_rc_number: text(input.rcNumber, 40) });
    case "terms": return rpc(await who("admin", true), "offer_letter_terms_save", { p_offer: uuid(input.offerId), p_revision: rev0(input.revision), p_terms: text(input.terms, 2000) });
    default: throw new AuthFailure("invalid_request", 404);
  }
}

export async function offerLetterTalent(action: string, input: Rec): Promise<Rec> {
  if (action !== "get") throw new AuthFailure("invalid_request", 404);
  return rpc(await who("talent", false), "offer_letter_talent_get", { p_application: uuid(input.applicationId) });
}

/**
 * Send signs the letter first with the sender's saved signature (offer-letter.sql). Returns null when signing worked or the
 * letter backend is not installed yet (then the offer is sent exactly as before), or the refusal to show instead.
 */
export async function signBeforeSend(offerId: string): Promise<Rec | null> {
  const w = await who("admin", true);
  const { data, error } = await adminClient("admin").rpc("offer_letter_sign", { p_actor_uid: w.uid, p_session_id: w.sessionId, p_offer: offerId });
  if (error) {
    // PGRST202: the function is not installed yet; sending must keep working until offer-letter.sql is applied.
    if ((error as { code?: string }).code === "PGRST202") return null;
    throw new AuthFailure("unavailable", 503);
  }
  const d = rec(data);
  if (d?.ok === true) return null;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: reason === "no_signature" ? "no_signature" : reason === "locked" || reason === "not_found" ? "invalid_transition" : "unavailable" };
}
