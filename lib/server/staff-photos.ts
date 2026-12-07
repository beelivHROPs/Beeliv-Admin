import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";
import { signProfilePhotos } from "./profile-photos";

/**
 * Staff profile pictures (docs/contracts/staff-photos.sql): a staff member's picture is their Passport photograph
 * document. staff_photo_list returns, for the people the viewer may already see, where the clean copy is stored; this
 * file signs short-lived read links for those keys. Only the link, the person id, the staff reference and the current
 * placement ids leave the server (never the object key, version id or anything from the service-role client).
 * Any failure of the feature itself (function not installed yet, storage error, bad data) returns an EMPTY list,
 * so the screens simply keep showing initials.
 */
export type StaffPhoto = { personId: string; staffReference: string; placementIds: string[]; url: string };

const BUCKET = "staff-document-clean";
const KEY = /^[0-9a-f-]{36}\/source\.(jpg|jpeg|png)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGN_SECONDS = 3600;
const APPLICANT_BUCKET = "applicant-document-clean";
const PROFILE_BUCKET = "profile-photos";
const PROFILE_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/photo\.(jpg|png|webp)$/;
const MAX = 500;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Calls the read-only function and signs the photos. Never throws: a failure is an empty list. */
export async function signStaffPhotos(app: "admin" | "client", uid: string, sessionId: string): Promise<StaffPhoto[]> {
  try {
    const server = adminClient(app);
    const { data, error } = await server.rpc("staff_photo_list", { p_actor_uid: uid, p_session_id: sessionId, p_app: app });
    const d = rec(data);
    if (error || d?.ok !== true || !Array.isArray(d.items)) return [];
    const items = d.items.slice(0, MAX).flatMap((raw) => {
      const r = rec(raw);
      const personId = str(r?.personId), objectKey = str(r?.objectKey);
      if (!r || !UUID.test(personId) || !KEY.test(objectKey)) return [];
      const placementIds = (Array.isArray(r.placementIds) ? r.placementIds : []).map(str).filter((x) => UUID.test(x)).map((x) => x.toLowerCase());
      return [{ personId: personId.toLowerCase(), staffReference: str(r.staffReference).slice(0, 40), placementIds, objectKey }];
    });
    if (!items.length) return [];
    const signed = await server.storage.from(BUCKET).createSignedUrls([...new Set(items.map((i) => i.objectKey))], SIGN_SECONDS);
    if (signed.error || !Array.isArray(signed.data)) return [];
    const urlOf = new Map<string, string>();
    for (const s of signed.data) if (!s.error && typeof s.path === "string" && typeof s.signedUrl === "string" && /^https:\/\//.test(s.signedUrl)) urlOf.set(s.path, s.signedUrl);
    return items.flatMap(({ objectKey, ...rest }) => {
      const url = urlOf.get(objectKey);
      return url ? [{ ...rest, url }] : [];
    });
  } catch {
    return [];
  }
}

/**
 * Applicants' pictures: the passport photograph they uploaded (docs/contracts/applicant-photos.sql). Admin gets them for the
 * applicants it may already see, keyed by person and application ids; the Client only for candidates shared with it once HR
 * verified the photo, keyed by candidate id (never a person id). Same signing and the same "failure = empty list" rule.
 */
export async function signApplicantPhotos(app: "admin" | "client", uid: string, sessionId: string): Promise<StaffPhoto[]> {
  try {
    const server = adminClient(app);
    const { data, error } = await server.rpc("applicant_photo_list", { p_actor_uid: uid, p_session_id: sessionId, p_app: app });
    const d = rec(data);
    if (error || d?.ok !== true || !Array.isArray(d.items)) return [];
    const items = d.items.slice(0, MAX).flatMap((raw) => {
      const r = rec(raw);
      const objectKey = str(r?.objectKey), personId = str(r?.personId);
      // Before talent-profile-photo.sql there is no "bucket": every key is a passport photograph.
      const bucket = r?.bucket === PROFILE_BUCKET ? PROFILE_BUCKET : APPLICANT_BUCKET;
      if (!r || !(bucket === PROFILE_BUCKET ? PROFILE_KEY : KEY).test(objectKey)) return [];
      const ids = (Array.isArray(r.ids) ? r.ids : []).map(str).filter((x) => UUID.test(x)).map((x) => x.toLowerCase());
      return ids.length ? [{ personId: app === "admin" && UUID.test(personId) ? personId.toLowerCase() : "", staffReference: "", placementIds: ids, objectKey, bucket }] : [];
    });
    if (!items.length) return [];
    // Each photo is signed from the bucket the database names: the applicant's own profile photo (talent-profile-photo.sql)
    // or, as the fallback, the clean copy of their passport photograph.
    const urlOf = new Map<string, string>();
    for (const b of [APPLICANT_BUCKET, PROFILE_BUCKET]) {
      const keys = [...new Set(items.filter((i) => i.bucket === b).map((i) => i.objectKey))];
      if (!keys.length) continue;
      const signed = await server.storage.from(b).createSignedUrls(keys, SIGN_SECONDS);
      if (signed.error || !Array.isArray(signed.data)) continue;
      for (const s of signed.data) if (!s.error && typeof s.path === "string" && typeof s.signedUrl === "string" && /^https:\/\//.test(s.signedUrl)) urlOf.set(`${b}:${s.path}`, s.signedUrl);
    }
    return items.flatMap(({ objectKey, bucket, ...rest }) => {
      const url = urlOf.get(`${bucket}:${objectKey}`);
      return url ? [{ ...rest, url }] : [];
    });
  } catch {
    return [];
  }
}

/** Admin: same identity proof as the other Admin reads (confirmed email, matching claims, AAL2), then the photo list. */
export async function adminStaffPhotos(): Promise<StaffPhoto[]> {
  const client = await sessionClient("admin");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", "org_read", `photos:${user.id}`);
  // Applicants first, so a person who is also staff shows their staff picture.
  // Own profile photos last (profile-photos.sql): a person's chosen photo wins over their passport photograph.
  const [applicants, staff, own] = await Promise.all([signApplicantPhotos("admin", user.id, claims.session_id as string), signStaffPhotos("admin", user.id, claims.session_id as string), signProfilePhotos("admin", user.id, claims.session_id as string)]);
  return [...applicants, ...staff, ...own.map(({ self: _self, ...p }) => p)];
}

/**
 * Staff app: the signed-in person's OWN photo (profile photo, else passport photograph) for the header circle and Profile
 * (docs/contracts/staff-photo-self.sql). Talent session with a confirmed email. Returns a one-hour link, or null when
 * there is no photo yet or the feature is not available (the circle then shows the default avatar).
 */
export async function selfStaffPhoto(): Promise<string | null> {
  const client = await sessionClient("talent");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  try {
    const server = adminClient("talent");
    const { data, error } = await server.rpc("staff_photo_self", { p_actor_uid: user.id, p_session_id: claims.session_id });
    const d = rec(data), key = str(d?.objectKey);
    if (error || d?.ok !== true || !KEY.test(key)) return null;
    const signed = await server.storage.from(BUCKET).createSignedUrl(key, SIGN_SECONDS);
    return !signed.error && typeof signed.data?.signedUrl === "string" && /^https:\/\//.test(signed.data.signedUrl) ? signed.data.signedUrl : null;
  } catch {
    return null;
  }
}
