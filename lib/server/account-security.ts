import "server-only";
import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { adminClient, sessionClient } from "./auth/session";
import { authConfig } from "./auth/config";
import { AuthFailure } from "./auth/service";
import { limitAuth } from "./auth/rate";
import type { AuthApp } from "./auth/policy";

/**
 * Settings → Security for the signed-in person, in one app (docs/contracts/account-security.sql): their signed-in devices,
 * signing out one or every other device, last signed in / out, and changing the password. The database only ever returns
 * the caller's own sessions (never IP addresses); this layer proves the session and parses a readable device label.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rec = Record<string, unknown>;

/** "Microsoft Edge on Windows" from a user agent: the browser and the system, never more. "" when it cannot tell. */
export function deviceLabel(ua: string): string {
  const s = ua || "";
  const browser = /Edg(e|A|iOS)?\//.test(s) ? "Microsoft Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /SamsungBrowser/.test(s) ? "Samsung Internet"
    : /FxiOS\/|Firefox\//.test(s) ? "Firefox" : /CriOS\/|Chrome\//.test(s) ? "Google Chrome" : /Safari\//.test(s) && /Version\//.test(s) ? "Safari" : "";
  const os = /iPhone/.test(s) ? "iPhone" : /iPad/.test(s) ? "iPad" : /Android/.test(s) ? "Android" : /Windows/.test(s) ? "Windows"
    : /Mac OS X|Macintosh/.test(s) ? "Mac" : /CrOS/.test(s) ? "Chromebook" : /Linux/.test(s) ? "Linux" : "";
  return browser && os ? `${browser} on ${os}` : browser || os || "";
}
const EARLIER = "Earlier sign-ins (device not recorded)";
type Row = { id: string; current: boolean; device: string; signedInAt: string | null; lastActiveAt: string | null };
const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

/**
 * One row per device: this device first (named from the browser in use now), then every other browser/system once with
 * all its sign-ins together (ids), so "Sign out" ends them all. Sign-ins from before devices were recorded share one row.
 */
function groupByDevice(rows: Row[], hereUa: string) {
  const here = deviceLabel(hereUa);
  const groups = new Map<string, { id: string; ids: string[]; current: boolean; device: string; signedInAt: string | null; lastActiveAt: string | null; count: number }>();
  for (const r of rows) {
    const device = r.current ? here || r.device || "This browser" : r.device || EARLIER;
    const key = r.current ? "__current" : device;
    const g = groups.get(key);
    if (!g) groups.set(key, { id: r.id, ids: [r.id], current: r.current, device, signedInAt: r.signedInAt, lastActiveAt: r.lastActiveAt, count: 1 });
    else {
      g.ids.push(r.id);
      g.count += 1;
      g.lastActiveAt = later(g.lastActiveAt, r.lastActiveAt);
      g.signedInAt = later(g.signedInAt, r.signedInAt);
    }
  }
  return [...groups.values()].sort((a, b) => (a.current ? -1 : b.current ? 1 : (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? "")));
}

async function signedIn(app: AuthApp) {
  const client = await sessionClient(app);
  const [{ data: identity, error: e1 }, { data: proof, error: e2 }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (e1 || e2 || !user?.email_confirmed_at || !user.email || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (app === "admin" && claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  return { client, uid: user.id, email: user.email, sessionId: claims.session_id as string };
}

async function rpc(app: AuthApp, fn: string, args: Rec): Promise<Rec> {
  const { data, error } = await adminClient(app).rpc(fn, args);
  if (error) throw new AuthFailure("unavailable", 503);
  const d = data && typeof data === "object" && !Array.isArray(data) ? (data as Rec) : {};
  if (d.ok === true) return d;
  if (d.reason === "no_access") throw new AuthFailure("no_access", 403);
  return { ok: false, reason: d.reason === "not_found" || d.reason === "invalid_request" ? d.reason : "unavailable" };
}

export async function accountSecurity(app: AuthApp, action: string, input: Rec): Promise<Rec> {
  const me = await signedIn(app);
  if (action === "get") {
    await limitAuth(app, "org_read", `account-security:${me.uid}`);
    const d = await rpc(app, "account_security_get", { p_actor_uid: me.uid, p_session_id: me.sessionId, p_app: app });
    if (d.ok !== true) return d;
    const rows: Row[] = (Array.isArray(d.sessions) ? d.sessions : []).map((raw) => {
      const r = raw && typeof raw === "object" ? (raw as Rec) : {};
      const at = (v: unknown) => (typeof v === "string" ? v : null);
      return { id: String(r.id ?? ""), current: r.current === true, device: deviceLabel(String(r.userAgent ?? "")), signedInAt: at(r.signedInAt), lastActiveAt: at(r.lastActiveAt) };
    });
    const hereUa = (await headers()).get("user-agent") ?? "";
    return { ok: true, sessions: groupByDevice(rows, hereUa), lastSignInAt: d.lastSignInAt ?? null, lastSignInDevice: d.lastSignInUserAgent ? deviceLabel(String(d.lastSignInUserAgent)) || null : null, lastSignOutAt: d.lastSignOutAt ?? null };
  }
  if (action === "revoke") {
    // One device row can hold several sign-ins: end them all (at most 20, the most the list returns).
    const ids = (Array.isArray(input.sessionIds) ? input.sessionIds : [input.sessionId]).filter((x): x is string => typeof x === "string" && UUID.test(x)).map((x) => x.toLowerCase());
    if (!ids.length || ids.length > 20) throw new AuthFailure("invalid_request", 400);
    await limitAuth(app, "org_write", `account-security:${me.uid}`);
    let last: Rec = { ok: true };
    for (const id of [...new Set(ids)]) {
      const r = await rpc(app, "account_session_revoke", { p_actor_uid: me.uid, p_session_id: me.sessionId, p_app: app, p_target: id });
      if (r.ok !== true && r.reason !== "not_found") last = r;
    }
    return last;
  }
  if (action === "revoke-others") {
    await limitAuth(app, "org_write", `account-security:${me.uid}`);
    return rpc(app, "account_sessions_revoke_others", { p_actor_uid: me.uid, p_session_id: me.sessionId, p_app: app });
  }
  if (action === "password") {
    const current = typeof input.current === "string" ? input.current : "";
    const next = typeof input.next === "string" ? input.next : "";
    if (!current || current.length > 256) throw new AuthFailure("invalid_request", 400);
    if (next.length < 8 || next.length > 256 || !/\d/.test(next)) return { ok: false, reason: "weak_password" };
    if (next === current) return { ok: false, reason: "same_password" };
    // Counts against the sign-in limit, so the current password cannot be guessed here.
    await limitAuth(app, "sign_in", `account-password:${me.uid}`);
    // Check the current password with a throwaway client, then end that extra session at once.
    const config = authConfig(app);
    const probe = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data: checked, error: wrong } = await probe.auth.signInWithPassword({ email: me.email, password: current });
    if (wrong || !checked.session) return { ok: false, reason: "wrong_password" };
    await adminClient(app).auth.admin.signOut(checked.session.access_token, "local").catch(() => undefined);
    const { error } = await me.client.auth.updateUser({ password: next });
    if (error) return { ok: false, reason: error.code === "weak_password" ? "weak_password" : error.code === "same_password" ? "same_password" : error.code === "insufficient_aal" ? "mfa_required" : "unavailable" };
    return { ok: true };
  }
  throw new AuthFailure("invalid_request", 404);
}
