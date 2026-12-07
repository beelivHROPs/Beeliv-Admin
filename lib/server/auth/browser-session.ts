import { createClient } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";
import { authConfig } from "./config";
import type { AuthApp } from "./policy";

/**
 * One sign-in per browser (lead 2026-12-07: "one device should be logged and not have duplicates"). This browser keeps
 * a private cookie with the session it last used for this app. When a NEW session shows up in the same browser (signed in
 * again), the previous one is ended at once, so Settings > Security lists each device once. Only a session of the SAME
 * person in the SAME app can be ended (account_session_revoke checks both). Never throws: a failure only leaves the
 * old session listed until it expires or is signed out from Settings.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function keepOneSessionPerBrowser(request: NextRequest, response: NextResponse, app: AuthApp, userId: string, sessionId: unknown): Promise<void> {
  try {
    if (typeof sessionId !== "string" || !UUID.test(sessionId) || !UUID.test(userId)) return;
    const name = `bv-browser-session-${app}`;
    const previous = request.cookies.get(name)?.value ?? "";
    if (previous === sessionId) return;
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (UUID.test(previous) && secret?.startsWith("sb_secret_")) {
      const server = createClient(authConfig(app).url, secret, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      await server.rpc("account_session_revoke", { p_actor_uid: userId, p_session_id: sessionId, p_app: app, p_target: previous.toLowerCase() });
    }
    response.cookies.set(name, sessionId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 400 });
  } catch {
    /* never block the page */
  }
}
