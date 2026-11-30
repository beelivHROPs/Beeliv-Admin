import "server-only";
import { adminClient, sessionClient } from "../auth/session";
import { AuthFailure } from "../auth/service";
import { limitAuth } from "../auth/rate";
import { projectCoverage } from "../../admin/ops/hr-coverage-types";

/**
 * HR coverage (docs/contracts/hr-assignments.sql): list (Ops and HR Managers read; canAssign = Head of Operations),
 * assign and unassign (Head of Operations only, permission hr.assign). Admin session with AAL2, exactly as
 * lib/server/payroll/admin.ts. The database re-checks the permission, the officer and the client; inputs are validated
 * strictly here first.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => { throw new AuthFailure("invalid_request", 400); };

async function actor(write: boolean) {
  const client = await sessionClient("admin");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", write ? "org_write" : "org_read", `hr-coverage:${user.id}`);
  return { uid: user.id, sessionId: claims.session_id as string };
}

const PLAIN = ["invalid_request", "not_found", "not_an_officer"];

async function call(fn: string, args: Rec, write: boolean) {
  const who = await actor(write);
  const { data, error } = await adminClient("admin").rpc(fn, { p_actor_uid: who.uid, p_session_id: who.sessionId, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === false) {
    const reason = typeof d.reason === "string" ? d.reason : "";
    if (reason === "no_access") throw new AuthFailure("no_access", 403);
    if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
    return { ok: false as const, reason: PLAIN.includes(reason) ? reason : "unavailable" };
  }
  if (d?.ok !== true) throw new AuthFailure("unavailable", 503);
  return d;
}

function only(input: Rec, keys: string[]) {
  if (Object.keys(input).some((k) => !keys.includes(k))) bad();
}
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const bool = (v: unknown): boolean => (typeof v === "boolean" ? v : bad());
/** null = all outlets; otherwise 1..100 distinct outlet ids. */
function outlets(v: unknown): string[] | null {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v) || v.length < 1 || v.length > 100) return bad();
  const ids = v.map(uuid);
  return new Set(ids).size === ids.length ? ids : bad();
}

export async function hrCoverageAdmin(action: string, input: Rec) {
  switch (action) {
    case "list": {
      only(input, []);
      const d = await call("hr_coverage_list", {}, false);
      if (d.ok !== true) return d;
      return { ok: true, ...projectCoverage(d) };
    }
    case "assign": {
      only(input, ["clientId", "personId", "outletIds", "inCharge", "replace"]);
      const d = await call("hr_assign", {
        p_client: uuid(input.clientId), p_person: uuid(input.personId), p_outlets: outlets(input.outletIds),
        p_in_charge: bool(input.inCharge), p_replace: bool(input.replace),
      }, true);
      return d.ok === true ? { ok: true } : d;
    }
    case "unassign": {
      only(input, ["clientId", "personId"]);
      const d = await call("hr_unassign", { p_client: uuid(input.clientId), p_person: uuid(input.personId) }, true);
      return d.ok === true ? { ok: true } : d;
    }
    default:
      throw new AuthFailure("invalid_request", 404);
  }
}
