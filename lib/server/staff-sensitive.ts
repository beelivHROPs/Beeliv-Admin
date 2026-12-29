import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";
import { createDecipheriv } from "node:crypto";

/**
 * Masked sensitive details (bank, NIN, next of kin) of one staff member, for the Admin staff page
 * (docs/contracts/staff-sensitive-admin-masks-2026-12-19.sql). Only the server-built masks leave the
 * database; full values stay encrypted. The database checks the Admin session, rights and client scope.
 */
export type SensitiveMask = { section: "bank" | "nin" | "next_of_kin"; masked: string; updatedAt: string; full?: string; why?: string };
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
  const { out: full, why } = await fullValuesWhy(user.id, claims.session_id, personId);
  return (Array.isArray(d.items) ? d.items : []).flatMap((raw) => {
    const r = rec(raw), section = str(r?.section);
    if (section !== "bank" && section !== "nin" && section !== "next_of_kin") return [];
    const masked = maskText(section, rec(r?.mask));
    const shown = full.get(section);
    return masked || shown ? [{ section, masked: masked || shown || "", updatedAt: str(r?.updatedAt), ...(shown ? { full: shown } : { why: why || "not_opened" }) }] : [];
  });
}

/* Lead 2026-12-13: Admin sees bank details and next of kin in full. Lead 2026-12-22: nothing hidden from HR, NIN in full too
   (shown once the database also returns the NIN record; until then NIN keeps its mask).
   Values are AES-256-GCM sealed by the Talent app (same scheme: lib/server/staff-enrollment/crypto.ts there).
   Without STAFF_SENSITIVE_KEYS on this server, or on any problem, the page simply keeps the masks. */
function keyRing(): Map<string, Buffer> | null {
  try {
    const parsed: unknown = JSON.parse(process.env.STAFF_SENSITIVE_KEYS ?? "");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const keys = new Map<string, Buffer>();
    for (const [id, v] of Object.entries(parsed)) { const k = Buffer.from(String(v), "base64"); if (k.length === 32) keys.set(id, k); }
    return keys.size ? keys : null;
  } catch { return null; }
}
function open(keys: Map<string, Buffer>, section: string, personId: string, r: Rec): Rec | null {
  try {
    const key = keys.get(str(r.keyId)); if (!key || r.encVersion !== 1) return null;
    const raw = Buffer.from(str(r.ciphertextHex), "hex"); if (raw.length < 17) return null;
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(str(r.nonceHex), "hex"));
    d.setAAD(Buffer.from(`beeliv:staff-sensitive:v1:${personId}:${section}`, "utf8"));
    d.setAuthTag(raw.subarray(raw.length - 16));
    return rec(JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString("utf8")));
  } catch { return null; }
}
async function fullValues(actor: string, session: string, personId: string): Promise<Map<string, string>> {
  return (await fullValuesWhy(actor, session, personId)).out;
}
/* `why` is a short code for the Admin page when values do not open (never a value or key):
   no_key (STAFF_SENSITIVE_KEYS missing or unreadable here), db_error, no_access, key_not_here (record sealed with a key id
   this server does not have), open_failed (key id present but the bytes do not match). */
async function fullValuesWhy(actor: string, session: string, personId: string): Promise<{ out: Map<string, string>; why: string }> {
  const out = new Map<string, string>();
  const keys = keyRing(); if (!keys) return { out, why: "no_key" };
  const { data, error } = await adminClient("admin").rpc("staff_sensitive_admin_values", { p_actor_uid: actor, p_session_id: session, p_person_id: personId });
  const d = rec(data);
  if (error) return { out, why: `db_error${error.code ? `_${error.code}` : ""}` };
  if (d?.ok !== true || !Array.isArray(d.items)) return { out, why: d?.reason === "no_access" ? "no_access" : "db_error" };
  let why = "";
  for (const raw of d.items) {
    const r = rec(raw), section = str(r?.section);
    if (!r || (section !== "bank" && section !== "nin" && section !== "next_of_kin" && section !== "accessibility")) continue;
    if (!keys.has(str(r.keyId))) { why = "key_not_here"; continue; }
    const v = open(keys, section, personId, r); if (!v) { why ||= "open_failed"; continue; }
    const yes = v.physicallyChallenged === true || str(v.physicallyChallenged).toLowerCase() === "yes" || str(v.physicallyChallenged) === "true";
    const text = section === "accessibility" ? (yes ? ["Yes", str(v.detail)].filter(Boolean).join(" · ") : "No")
      : section === "nin" ? str(v.nin)
      : section === "bank"
      ? [str(v.accountNumber), str(v.bankName), str(v.accountName)].filter(Boolean).join(" · ")
      : [str(v.name), str(v.relationship), str(v.phone), str(v.address)].filter(Boolean).join(" · ");
    if (text) out.set(section, text);
  }
  return { out, why };
}

/* Payroll bank column (lead 2026-12-13: Admin sees bank details in full). Same session, rights and client-scope checks as
   the staff page, per person (staff_sensitive_admin_values). People out of scope or with nothing saved are simply left out. */
export type BankDetail = { personId: string; bankName: string; accountName: string; accountNumber: string };
export async function adminStaffBankDetails(personIds: unknown): Promise<BankDetail[] | null> {
  if (!Array.isArray(personIds) || personIds.length > 200 || !personIds.every((id) => typeof id === "string" && UUID.test(id))) throw new AuthFailure("invalid_request", 400);
  const client = await sessionClient("admin");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `payroll-bank:${user.id}`);
  const keys = keyRing(); if (!keys) return null;
  const session = claims.session_id;
  const out: BankDetail[] = [];
  for (const personId of [...new Set(personIds as string[])]) {
    const { data, error } = await adminClient("admin").rpc("staff_sensitive_admin_values", { p_actor_uid: user.id, p_session_id: session, p_person_id: personId });
    const d = rec(data); if (error || d?.ok !== true || !Array.isArray(d.items)) continue;
    const r = d.items.map(rec).find((x) => str(x?.section) === "bank"); if (!r) continue;
    const v = open(keys, "bank", personId, r); if (!v || !str(v.accountNumber)) continue;
    out.push({ personId, bankName: str(v.bankName), accountName: str(v.accountName), accountNumber: str(v.accountNumber) });
  }
  return out;
}

/* Lead 2026-12-19: everything the staff member entered in Talent (personal details and work history), read-only,
   built into display rows here. Same checks as the masks (staff_profile_admin_read). Empty when nothing was entered. */
export type ProfileRow = { label: string; value: string };
export type WorkEntry = { title: string; lines: string[] };
const PERSONAL: [string, string][] = [["sex", "Sex"], ["birthday", "Date of birth"], ["relationshipStatus", "Relationship status"], ["nationality", "Nationality"], ["stateOfOrigin", "State of origin"], ["lga", "LGA"], ["homeAddress", "Home address"], ["education", "Education"]];
function month(v: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(v); if (!m) return v;
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}
function educationText(v: string): string {
  try {
    const parsed: unknown = JSON.parse(v);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const parts = list.map((x) => { const r = rec(x); return r ? Object.values(r).filter((y) => typeof y === "string" && y.trim()).join(", ") : typeof x === "string" ? x : ""; }).filter(Boolean);
    return parts.join(" · ") || v;
  } catch { return v; }
}
export async function adminStaffProfile(personId: unknown): Promise<{ personal: ProfileRow[]; work: WorkEntry[] }> {
  if (typeof personId !== "string" || !UUID.test(personId)) throw new AuthFailure("invalid_request", 400);
  const client = await sessionClient("admin");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `profile:${user.id}`);
  const { data, error } = await adminClient("admin").rpc("staff_profile_admin_read", { p_actor_uid: user.id, p_session_id: claims.session_id, p_person_id: personId });
  const d = rec(data);
  if (error || !d) throw new AuthFailure("unavailable", 503);
  if (d.ok !== true) throw new AuthFailure(d.reason === "no_access" ? "no_access" : "unavailable", d.reason === "no_access" ? 403 : 503);
  const p = rec(d.personal);
  // Every field is listed; one the person has not filled in reads "Not added" (lead 2026-12-22: nothing invisible).
  const personal: ProfileRow[] = PERSONAL.flatMap(([k, label]) => {
    const raw = p ? str(p[k]).trim() : ""; if (!raw) return [{ label, value: "Not added" }];
    const value = k === "birthday" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : k === "education" ? educationText(raw) : raw;
    return [{ label, value }];
  });
  const work: WorkEntry[] = (Array.isArray(d.employment) ? d.employment : []).flatMap((raw) => {
    const e = rec(raw); if (!e || !str(e.organisation).trim()) return [];
    const when = [month(str(e.startMonth)), str(e.endMonth) ? month(str(e.endMonth)) : str(e.slot) === "current" ? "now" : ""].filter(Boolean).join(" – ");
    return [{
      title: `${str(e.slot) === "current" ? "Current" : "Previous"}: ${[str(e.position), str(e.organisation)].filter(Boolean).join(" at ")}`,
      lines: [[str(e.location), when].filter(Boolean).join(" · "), str(e.manager) ? `Manager: ${str(e.manager)}${str(e.contact) ? ` (${str(e.contact)})` : ""}` : str(e.contact) ? `Contact: ${str(e.contact)}` : "", str(e.description)].filter(Boolean),
    }];
  });
  const challenge = (await fullValues(user.id, claims.session_id, personId)).get("accessibility");
  personal.push({ label: "Physical challenge", value: challenge || "Not added" });
  return { personal, work };
}
