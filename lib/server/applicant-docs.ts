import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Applicant documentation and HR document review (docs/contracts/applicant-documentation.sql). The database decides who may
 * read, open or decide, and records every opening. A file is reached only through a 60-second link made after that decision;
 * bucket and key never leave this module.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\/source\.(pdf|docx|jpg|jpeg|png)$/;
const PLAIN = ["stale", "invalid_request", "invalid_transition", "not_found", "note_required", "open_first", "documents", "signature"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const text = (v: unknown, min: number, max: number): string => (typeof v === "string" && v.trim().length >= min && v.trim().length <= max ? v.trim() : bad());

async function call(app: "admin" | "talent", fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth(app, app === "admin" ? (write ? "org_write" : "org_read") : write ? "staff_enroll_write" : "staff_enroll_read", `applicant-docs:${user.id}`);
  const { data, error } = await adminClient(app).rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

export async function applicantDocsAdmin(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": return call("admin", "recruitment_docs_admin_list", { p_application: uuid(input.applicationId) }, false);
    case "open": {
      const d = await call("admin", "recruitment_docs_admin_open", { p_application: uuid(input.applicationId), p_version: uuid(input.versionId) }, true);
      if (d.ok !== true) return d;
      if (d.bucket !== "applicant-document-clean" || typeof d.objectKey !== "string" || !KEY.test(d.objectKey)) throw new AuthFailure("unavailable", 503);
      const { data, error } = await adminClient("admin").storage.from("applicant-document-clean").createSignedUrl(d.objectKey, 60);
      if (error || !data?.signedUrl) throw new AuthFailure("unavailable", 503);
      return { ok: true, url: data.signedUrl };
    }
    case "decide": {
      const decision = input.decision === "verified" || input.decision === "resubmission_required" ? input.decision : bad();
      return call("admin", "recruitment_docs_admin_decide", { p_application: uuid(input.applicationId), p_version: uuid(input.versionId), p_decision: decision, p_message: decision === "verified" ? null : text(input.message, 1, 300) }, true);
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}

export async function applicantDocsTalent(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "mine": return call("talent", "recruitment_documentation_mine", {}, false);
    case "submit": {
      const accepted = input.accepted === 6 ? 6 : bad();
      return call("talent", "recruitment_documentation_submit", { p_application: uuid(input.applicationId), p_terms_version: text(input.termsVersion, 4, 60), p_accepted: accepted, p_signature: text(input.signature, 2, 200) }, true);
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}
