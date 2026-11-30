import "server-only";
import { adminClient, sessionClient } from "./auth/session";
import { AuthFailure, enforceOrigin } from "./auth/service";
import { readJson } from "./public-enquiries/handler";
import { limitAuth, RateFailure } from "./auth/rate";

/**
 * In-app notifications (the bell) for the Client and Talent apps (docs/contracts/notifications.sql).
 * notifications_list / notifications_mark_read are service_role only: this layer verifies the signed-in session, bounds
 * the input, forwards the auth uid + session id, and keeps only the documented fields of the answer. The database
 * re-checks the caller with that app's own identity gate and only ever returns or changes the caller's own rows.
 * Talent covers both Staff and Applicant (one login).
 */
export type NotificationsApp = "client" | "talent" | "admin";
export type LiveNotificationItem = { id: string; kind: string; title: string; body: string; link: string | null; createdAt: string; readAt: string | null; unread: boolean };
export type LiveNotificationPage = { unread: number; items: LiveNotificationItem[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND = /^[a-z]+(\.[a-z_]+)+$/;
const PAGE = 20;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const iso = (v: unknown) => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : "");
const count = (v: unknown) => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : 0);

async function actor(app: NotificationsApp, write: boolean) {
  const client = await sessionClient(app, undefined, true);
  const [{ data: identity, error: identityError }, { data: proof, error: proofError }] = await Promise.all([client.auth.getUser(), client.auth.getClaims()]);
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" ||
      !UUID.test(claims.session_id) || typeof claims.exp !== "number" || claims.exp <= Date.now() / 1000) throw new AuthFailure("unauthenticated", 401);
  // Own bucket, so the bell's polling never uses up another feature's reads.
  // Admin needs the second sign-in step (aal2), like every other Admin route.
  if (app === "admin" && claims?.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  const action = app === "talent" ? (write ? "staff_enroll_write" : "staff_enroll_read") : write ? "org_write" : "org_read";
  try {
    await limitAuth(app, action, `notifications:${user.id}`);
  } catch (error) {
    if (error instanceof RateFailure) throw new AuthFailure("rate_limited", 429);
    throw new AuthFailure("unavailable", 503);
  }
  return { uid: user.id, sessionId: claims.session_id as string };
}

function refusal(data: Rec | null): never {
  const reason = str(data?.reason, 40);
  if (reason === "no_access" || reason === "agreement_required") throw new AuthFailure(reason, 403);
  if (reason === "invalid_request") throw new AuthFailure("invalid_request", 400);
  throw new AuthFailure("unavailable", 503);
}

function item(raw: unknown): LiveNotificationItem | null {
  const n = rec(raw);
  if (!n || !UUID.test(str(n.id)) || !iso(n.createdAt)) return null;
  const kind = str(n.kind, 40);
  const link = str(n.link);
  const readAt = iso(n.readAt) || null;
  return {
    id: str(n.id).toLowerCase(), kind: KIND.test(kind) ? kind : "general.notice", title: str(n.title, 200), body: str(n.body, 600),
    // In-app paths only (the database already refuses anything else).
    link: link.startsWith("/") && !link.startsWith("//") ? link : null, createdAt: iso(n.createdAt), readAt, unread: readAt === null,
  };
}

/** Newest first, one page. `before` (an ISO time) = only older than that ("Show more"). Bad input fails before sign-in work. */
export async function listNotifications(app: NotificationsApp, before: string | null): Promise<LiveNotificationPage> {
  if (before !== null && !iso(before)) throw new AuthFailure("invalid_request", 400);
  const who = await actor(app, false);
  const { data, error } = await adminClient(app).rpc("notifications_list", {
    p_actor_uid: who.uid, p_session_id: who.sessionId, p_app: app, p_limit: PAGE, p_before: before,
  });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok !== true) refusal(d);
  return { unread: count(d.unread), items: (Array.isArray(d.items) ? d.items : []).slice(0, 50).map(item).filter((x): x is LiveNotificationItem => !!x) };
}

/** Marks the caller's own notifications read: { ids: [...] } (1-200), or {} for all. Returns the new unread count. */
export async function markNotificationsRead(app: NotificationsApp, input: unknown): Promise<{ unread: number }> {
  const r = rec(input);
  if (!r || !Object.keys(r).every((k) => k === "ids")) throw new AuthFailure("invalid_request", 400);
  let ids: string[] | null = null;
  if (r.ids !== undefined && r.ids !== null) {
    if (!Array.isArray(r.ids) || r.ids.length < 1 || r.ids.length > 200 || !r.ids.every((x) => typeof x === "string" && UUID.test(x))) throw new AuthFailure("invalid_request", 400);
    ids = [...new Set((r.ids as string[]).map((x) => x.toLowerCase()))];
  }
  const who = await actor(app, true);
  const { data, error } = await adminClient(app).rpc("notifications_mark_read", { p_actor_uid: who.uid, p_session_id: who.sessionId, p_app: app, p_ids: ids });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok !== true) refusal(d);
  return { unread: count(d.unread) };
}

/** Shared route handlers: GET = list (?before=), POST = mark read. Same-origin JSON only for POST. */
export function notificationRoutes(app: NotificationsApp) {
  const HEADERS = { "Cache-Control": "private, no-store" };
  const fail = (error: unknown) => {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  };
  return {
    async GET(request: Request) {
      try {
        const before = new URL(request.url).searchParams.get("before");
        return Response.json({ ok: true, ...(await listNotifications(app, before)) }, { headers: HEADERS });
      } catch (error) {
        return fail(error);
      }
    },
    async POST(request: Request) {
      try {
        enforceOrigin(request, app);
        const input = await readJson(request).catch(() => null);
        return Response.json({ ok: true, ...(await markNotificationsRead(app, input)) }, { headers: HEADERS });
      } catch (error) {
        return fail(error);
      }
    },
  };
}
