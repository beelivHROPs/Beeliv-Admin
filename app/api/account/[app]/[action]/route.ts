import { readJson } from "@/lib/server/public-enquiries/handler";
import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { accountSecurity } from "@/lib/server/account-security";
import type { AuthApp } from "@/lib/server/auth/policy";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };
const APPS: AuthApp[] = ["admin", "client", "talent"];

/** Settings → Security (docs/contracts/account-security.sql). Same-origin JSON; the caller's own sessions only. */
export async function POST(request: Request, context: { params: Promise<{ app: string; action: string }> }) {
  try {
    const { app, action } = await context.params;
    if (!APPS.includes(app as AuthApp)) throw new AuthFailure("invalid_request", 404);
    enforceOrigin(request, app as AuthApp);
    const input = await readJson(request);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new AuthFailure("invalid_request");
    return Response.json(await accountSecurity(app as AuthApp, action, input as Record<string, unknown>), { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
