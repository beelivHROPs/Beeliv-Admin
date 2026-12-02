import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";
import { signBeforeSend } from "./offer-letter";

/**
 * Offers (docs/contracts/offers.sql). The offer_* functions are service_role only and re-check the session, role, scope,
 * revision, pay rule and every state change. This layer verifies the session, bounds the input, and forwards.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PLAIN = ["stale", "invalid_request", "invalid_transition", "not_found", "dates", "already_open", "note_required", "expired", "person_unavailable", "outlet_inactive", "already_placed", "inviter_unavailable"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const rev = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= 1_000_000 ? (v as number) : bad());
const text = (v: unknown, min: number, max: number): string => (typeof v === "string" && v.trim().length >= min && v.trim().length <= max ? v.trim() : bad());
const day = (v: unknown): string => (typeof v === "string" && DAY.test(v) ? v : bad());
const optDay = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : day(v));

async function call(app: "admin" | "talent", fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth(app, app === "admin" ? (write ? "org_write" : "org_read") : write ? "staff_enroll_write" : "staff_enroll_read", `offers:${user.id}`);
  const { data, error } = await adminClient(app).rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

function content(v: unknown): Rec {
  const p = rec(v) ?? bad();
  if (!Array.isArray(p.pay) || p.pay.length < 1 || p.pay.length > 20) bad();
  return {
    outletId: uuid(p.outletId), role: text(p.role, 1, 80), employmentType: text(p.employmentType, 1, 100), location: text(p.location, 1, 200), reportingTo: text(p.reportingTo ?? "", 0, 120),
    startDate: day(p.startDate), expiresOn: optDay(p.expiresOn) ?? "",
    pay: (p.pay as unknown[]).map((x) => {
      const l = rec(x) ?? bad();
      return { label: text(l.label, 1, 60), value: text(l.value, 1, 80), visibility: l.visibility === "internal" ? "internal" : l.visibility === "public" ? "public" : bad() };
    }),
  };
}

export async function offersAdmin(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("admin", "offer_admin_list", {}, false);
    case "get": return call("admin", "offer_admin_get", { p_id: uuid(input.id) }, false);
    case "save": {
      const fresh = input.id === null || input.id === undefined;
      return call("admin", "offer_admin_save", { p_id: fresh ? null : uuid(input.id), p_revision: fresh ? null : rev(input.revision), p_application: fresh ? uuid(input.applicationId) : null, p: content(input.content) }, true);
    }
    case "action": {
      const a = (["submit", "approve", "send", "withdraw", "resend"] as const).find((x) => x === input.action) ?? bad();
      // Sending signs the offer letter first with the sender's saved signature (offer-letter.sql).
      if (a === "send") {
        const refused = await signBeforeSend(uuid(input.id));
        if (refused) return refused;
      }
      return call("admin", "offer_admin_action", { p_id: uuid(input.id), p_revision: rev(input.revision), p_action: a, p_note: input.note ? text(input.note, 1, 500) : null, p_expires: optDay(input.expiresOn) }, true);
    }
    case "confirm": return call("admin", "offer_admin_confirm", { p_id: uuid(input.id), p_revision: rev(input.revision), p_outlet: uuid(input.outletId), p_role: text(input.role, 1, 80), p_start: day(input.startDate) }, true);
    default: throw new AuthFailure("invalid_request", 404);
  }
}

export async function offersTalent(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("talent", "offer_talent_list", {}, false);
    case "view":
    case "accept":
    case "decline": return call("talent", "offer_talent_act", { p_id: uuid(input.id), p_revision: rev(input.revision), p_action: action, p_reason: input.reason ? text(input.reason, 1, 500) : null }, true);
    default: throw new AuthFailure("invalid_request", 404);
  }
}
