import "server-only";
import { adminClient, sessionClient } from "../auth/session";
import { AuthFailure } from "../auth/service";
import { limitAuth } from "../auth/rate";

/**
 * Admin Inbox (docs/contracts/inbox.sql). The inbox_* functions are service_role only and re-check the session (aal2), the
 * permission, the HR officer's client scope, the revision and every rule. This layer verifies the session, bounds the
 * input before any sign-in work, and forwards.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIEWS = ["all", "unread", "mine", "unassigned", "late", "new", "open", "waiting", "escalated", "resolved"] as const;
const CASE_TYPES = ["request", "support", "enquiry", "talent"] as const;
const STATUSES = ["open", "waiting", "escalated", "resolved"] as const;
const PLAIN = ["stale", "no_change", "email_not_ready", "person_cannot_open", "invalid_request"];
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => {
  throw new AuthFailure("invalid_request", 400);
};
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const revision = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= 1_000_000 ? (v as number) : bad());
const text = (v: unknown, max: number): string => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= max ? s : bad();
};
const only = (input: Rec, keys: string[]) => {
  if (!Object.keys(input).every((k) => keys.includes(k))) bad();
};

async function call(fn: string, args: Rec, write: boolean): Promise<Rec> {
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user;
  const claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", write ? "org_write" : "org_read", `inbox:${user.id}`);
  const { data, error } = await adminClient("admin").rpc(fn, { p_actor_uid: user.id, p_session_id: claims.session_id, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === true) return d;
  const reason = typeof d?.reason === "string" ? d.reason : "";
  if (reason === "no_access") throw new AuthFailure("no_access", 403);
  return { ok: false, reason: PLAIN.includes(reason) ? reason : "unavailable" };
}

export async function inboxAdmin(action: string, input: Rec): Promise<Rec> {
  switch (action) {
    case "list": {
      only(input, ["view", "search", "before", "type"]);
      const view = VIEWS.find((v) => v === (input.view ?? "all")) ?? bad();
      const search = input.search == null ? "" : typeof input.search === "string" && input.search.length <= 100 ? input.search : bad();
      const before = input.before == null ? null : typeof input.before === "string" && input.before.length <= 40 && !Number.isNaN(Date.parse(input.before)) ? input.before : bad();
      // Optional conversation type (inbox_cases.source). Left out, the list is every type, as before.
      const type = input.type == null ? null : CASE_TYPES.find((t) => t === input.type) ?? bad();
      return call("inbox_list", { p_view: view, p_search: search, p_limit: 30, p_before: before, ...(type ? { p_source: type } : {}) }, false);
    }
    case "get":
      only(input, ["id", "mark"]);
      return call("inbox_get", { p_case: uuid(input.id), p_mark: input.mark === true }, false);
    // The structured fields behind the first message (docs/contracts/inbox-source.sql).
    case "source":
      only(input, ["id"]);
      return call("inbox_source", { p_case: uuid(input.id) }, false);
    case "reply":
      only(input, ["id", "revision", "body", "resolve"]);
      return call("inbox_reply", { p_case: uuid(input.id), p_revision: revision(input.revision), p_body: text(input.body, 1000), p_resolve: input.resolve === true }, true);
    case "note":
      only(input, ["id", "revision", "body"]);
      return call("inbox_note", { p_case: uuid(input.id), p_revision: revision(input.revision), p_body: text(input.body, 2000) }, true);
    case "status": {
      only(input, ["id", "revision", "status", "reason"]);
      const status = STATUSES.find((s) => s === input.status) ?? bad();
      const reason = input.reason == null || input.reason === "" ? null : text(input.reason, 500);
      return call("inbox_status", { p_case: uuid(input.id), p_revision: revision(input.revision), p_status: status, p_reason: reason }, true);
    }
    case "assign":
      only(input, ["id", "revision", "personId"]);
      return call("inbox_assign", { p_case: uuid(input.id), p_revision: revision(input.revision), p_person: input.personId == null ? null : uuid(input.personId) }, true);
    default:
      throw new AuthFailure("invalid_request", 404);
  }
}
