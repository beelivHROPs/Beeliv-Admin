import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";

/**
 * The Admin Overview banner (docs/contracts/admin-banner.sql): one picture for the whole Admin app, kept in the private
 * "profile-photos" bucket. Every Admin team member reads it (one-hour signed link); only the HR Manager and the Head of
 * Operations may change or remove it (the database decides). Upload = a one-time signed upload link, then "save".
 */
const BUCKET = "profile-photos";
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/banner\.(jpg|png|webp)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function adminBanner(action: string, input: Rec): Promise<Rec> {
  const client = await sessionClient("admin");
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", action === "get" ? "org_read" : "org_write", `admin-banner:${user.id}`);
  const server = adminClient("admin");
  const base = { p_actor_uid: user.id, p_session_id: claims.session_id };
  const fail = (d: Rec | null): Rec => {
    if (d?.reason === "no_access") throw new AuthFailure("no_access", 403);
    return { ok: false, reason: d?.reason === "file_missing" ? "file_missing" : d?.reason === "invalid_request" ? "invalid_request" : "unavailable" };
  };

  if (action === "get") {
    const { data, error } = await server.rpc("admin_banner_get", base);
    const d = rec(data);
    if (error) throw new AuthFailure("unavailable", 503);
    if (d?.ok !== true) return fail(d);
    const key = str(d.objectKey);
    let url: string | null = null;
    if (KEY.test(key)) {
      const signed = await server.storage.from(BUCKET).createSignedUrl(key, 3600);
      url = !signed.error && typeof signed.data?.signedUrl === "string" && /^https:\/\//.test(signed.data.signedUrl) ? signed.data.signedUrl : null;
    }
    return { ok: true, url, canEdit: d.canEdit === true };
  }
  if (action === "begin") {
    const ext = input.ext === "png" || input.ext === "webp" ? input.ext : input.ext === "jpg" ? "jpg" : null;
    if (!ext) throw new AuthFailure("invalid_request", 400);
    const { data, error } = await server.rpc("admin_banner_begin", { ...base, p_ext: ext });
    const d = rec(data);
    if (error) throw new AuthFailure("unavailable", 503);
    if (d?.ok !== true || !KEY.test(str(d.key))) return fail(d);
    const up = await server.storage.from(BUCKET).createSignedUploadUrl(str(d.key));
    if (up.error || !up.data?.signedUrl) throw new AuthFailure("unavailable", 503);
    return { ok: true, key: d.key, uploadUrl: up.data.signedUrl };
  }
  if (action === "save" || action === "remove") {
    if (action === "save" && !KEY.test(str(input.key))) throw new AuthFailure("invalid_request", 400);
    const { data, error } = action === "save" ? await server.rpc("admin_banner_save", { ...base, p_key: str(input.key) }) : await server.rpc("admin_banner_remove", base);
    const d = rec(data);
    if (error) throw new AuthFailure("unavailable", 503);
    if (d?.ok !== true) return fail(d);
    const old = str(d.oldKey);
    if (KEY.test(old)) await server.storage.from(BUCKET).remove([old]).catch(() => null); // a leftover file is private and harmless
    return { ok: true };
  }
  throw new AuthFailure("invalid_request", 404);
}
