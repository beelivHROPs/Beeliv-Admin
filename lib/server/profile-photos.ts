import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * Own profile photos (docs/contracts/profile-photos.sql): Admin team members and Client users upload their own photo.
 * Private bucket "profile-photos"; the database decides who may see whose photo and issues one random upload key per
 * upload. This layer proves the session, signs short-lived links, issues signed upload URLs and deletes replaced files.
 * Any failure of the read side returns an empty list, so screens keep showing initials.
 */
export type ProfilePhoto = { personId: string; staffReference: string; placementIds: string[]; url: string; self: boolean };
const BUCKET = "profile-photos";
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/photo\.(jpg|png|webp)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGN_SECONDS = 3600;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The photos this person may see, signed. Never throws. */
export async function signProfilePhotos(app: "admin" | "client", uid: string, sessionId: string): Promise<ProfilePhoto[]> {
  try {
    const server = adminClient(app);
    const { data, error } = await server.rpc("profile_photo_list", { p_actor_uid: uid, p_session_id: sessionId, p_app: app });
    const d = rec(data);
    if (error || d?.ok !== true || !Array.isArray(d.items)) return [];
    const items = d.items.slice(0, 1000).flatMap((raw) => {
      const r = rec(raw);
      const personId = str(r?.personId), objectKey = str(r?.objectKey);
      return r && UUID.test(personId) && KEY.test(objectKey) ? [{ personId: personId.toLowerCase(), objectKey, self: r.self === true }] : [];
    });
    if (!items.length) return [];
    const signed = await server.storage.from(BUCKET).createSignedUrls(items.map((i) => i.objectKey), SIGN_SECONDS);
    if (signed.error || !Array.isArray(signed.data)) return [];
    const urlOf = new Map<string, string>();
    for (const s of signed.data) if (!s.error && typeof s.path === "string" && typeof s.signedUrl === "string" && /^https:\/\//.test(s.signedUrl)) urlOf.set(s.path, s.signedUrl);
    return items.flatMap(({ objectKey, personId, self }) => {
      const url = urlOf.get(objectKey);
      return url ? [{ personId, staffReference: "", placementIds: [], url, self }] : [];
    });
  } catch {
    return [];
  }
}

/** begin / save / remove / self for a proven actor of either app. */
export async function profilePhotoAction(app: "admin" | "client", uid: string, sessionId: string, action: string, input: Rec): Promise<Rec> {
  const server = adminClient(app);
  const base = { p_actor_uid: uid, p_session_id: sessionId, p_app: app };
  const fail = (d: Rec | null): Rec => {
    if (d?.reason === "no_access") throw new AuthFailure("no_access", 403);
    return { ok: false, reason: d?.reason === "file_missing" ? "file_missing" : d?.reason === "invalid_request" ? "invalid_request" : "unavailable" };
  };
  if (action === "self") {
    const mine = (await signProfilePhotos(app, uid, sessionId)).find((p) => p.self);
    return { ok: true, url: mine?.url ?? null };
  }
  if (action === "begin") {
    const ext = input.ext === "png" || input.ext === "webp" ? input.ext : input.ext === "jpg" ? "jpg" : null;
    if (!ext) throw new AuthFailure("invalid_request", 400);
    const { data, error } = await server.rpc("profile_photo_begin", { ...base, p_ext: ext });
    const d = rec(data);
    if (error) throw new AuthFailure("unavailable", 503);
    if (d?.ok !== true || !KEY.test(str(d.key))) return fail(d);
    const up = await server.storage.from(BUCKET).createSignedUploadUrl(str(d.key));
    if (up.error || !up.data?.signedUrl) throw new AuthFailure("unavailable", 503);
    return { ok: true, key: d.key, uploadUrl: up.data.signedUrl };
  }
  if (action === "save" || action === "remove") {
    if (action === "save" && !KEY.test(str(input.key))) throw new AuthFailure("invalid_request", 400);
    const { data, error } = action === "save" ? await server.rpc("profile_photo_save", { ...base, p_key: str(input.key) }) : await server.rpc("profile_photo_remove", base);
    const d = rec(data);
    if (error) throw new AuthFailure("unavailable", 503);
    if (d?.ok !== true) return fail(d);
    const old = str(d.oldKey);
    if (KEY.test(old)) await server.storage.from(BUCKET).remove([old]).catch(() => null); // a leftover file is harmless; it is private
    return { ok: true };
  }
  throw new AuthFailure("invalid_request", 404);
}

/** Admin: confirmed email, matching claims, AAL2. */
export async function adminProfilePhoto(action: string, input: Rec): Promise<Rec> {
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", action === "self" ? "org_read" : "org_write", `profile-photo:${user.id}`);
  return profilePhotoAction("admin", user.id, claims.session_id as string, action, input);
}
