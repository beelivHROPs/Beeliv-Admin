import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Tests & Forms (docs/contracts/forms.sql). The form_* functions are service_role only and re-check the session, the
 * permission (form.manage / form.review), the HR Officer's client scope, the audience and the revision. This layer verifies
 * the session, bounds the input before any database work, and forwards. People taking a form never receive answer keys:
 * the database leaves them out.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAIN = ["stale", "invalid_request", "incomplete", "not_found", "already_sent"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const optUuid = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : uuid(v));
const int = (v: unknown, max: number): number => (Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : bad());
const obj = (v: unknown, maxBytes: number): Rec => {
  const o = rec(v) ?? bad();
  return JSON.stringify(o).length <= maxBytes ? o : bad();
};

/** Same-origin JSON body up to 256 KB (forms carry their questions). */
export async function readFormsJson(request: Request): Promise<Rec> {
  const type = request.headers.get("content-type")?.split(";")[0].trim();
  if (type !== "application/json") bad();
  if (Number(request.headers.get("content-length")) > 262_144) bad();
  const text = await request.text();
  if (text.length > 262_144) bad();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return bad();
  }
  return rec(parsed) ?? bad();
}

async function call(app: "admin" | "talent", fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth(app, app === "admin" ? (write ? "org_write" : "org_read") : write ? "staff_enroll_write" : "staff_enroll_read", `forms:${user.id}`);
  const { data, error } = await adminClient(app).rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

const RECOMMENDATIONS = ["proceed", "hold", "needs-another-stage"];
const STATUS_ACTIONS = ["published", "archived", "draft", "duplicate"];

/** Admin: list, results, submission, save, action (publish / archive / back to draft / duplicate), mark. */
export async function formsAdmin(action: string, input: Rec): Promise<Rec> {
  if (action === "list") return call("admin", "form_admin_list", {}, false);
  if (action === "results") return call("admin", "form_admin_results", { p_form: uuid(input.id) }, false);
  if (action === "submission") return call("admin", "form_admin_submission", { p_id: uuid(input.id) }, false);
  if (action === "save") {
    const id = optUuid(input.id);
    return call("admin", "form_admin_save", { p_id: id, p_revision: id ? int(input.revision, 1_000_000) : null, p_input: obj(input.form, 220_000) }, true);
  }
  if (action === "action") {
    const what = typeof input.action === "string" && STATUS_ACTIONS.includes(input.action) ? input.action : bad();
    return call("admin", "form_admin_action", { p_id: uuid(input.id), p_revision: what === "duplicate" ? null : int(input.revision, 1_000_000), p_action: what }, true);
  }
  if (action === "mark") {
    const reco = input.recommendation === null || input.recommendation === undefined ? null : typeof input.recommendation === "string" && RECOMMENDATIONS.includes(input.recommendation) ? input.recommendation : bad();
    return call("admin", "form_admin_mark", { p_id: uuid(input.id), p_revision: int(input.revision, 1_000_000), p_marks: obj(input.marks, 20_000), p_recommendation: reco }, true);
  }
  return bad();
}

/** Talent (applicant or staff): the published forms for them, and sending their own answers once. */
export async function formsTalent(as: "applicant" | "staff", action: string, input: Rec): Promise<Rec> {
  if (action === "list") return call("talent", "form_taker_list", { p_as: as }, false);
  if (action === "submit") {
    const started = typeof input.startedAt === "string" && input.startedAt.length <= 40 && !Number.isNaN(Date.parse(input.startedAt)) ? new Date(Date.parse(input.startedAt)).toISOString() : bad();
    return call("talent", "form_taker_submit", {
      p_as: as, p_form: uuid(input.formId), p_version: int(input.formVersion, 100_000), p_started_at: started,
      p_answers: obj(input.answers, 100_000), p_other_text: obj(input.otherText ?? {}, 20_000), p_application: optUuid(input.applicationId),
    }, true);
  }
  return bad();
}
