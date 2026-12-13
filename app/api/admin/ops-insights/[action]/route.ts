import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { clientRatings, opsInsights } from "@/lib/server/ops-insights";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };

/** Ops Activity / Setup checklist / published agreements (admin, docs/contracts/ops-activity-setup.sql). Read only. */
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await context.params;
    enforceOrigin(request, "admin");
    // Small JSON body; only the staff-* actions read it (staffId).
    const text = await request.text();
    if (text.length > 512) throw new AuthFailure("invalid_request", 413);
    let body: Record<string, unknown> = {};
    try { const parsed: unknown = text ? JSON.parse(text) : {}; if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>; } catch { throw new AuthFailure("invalid_request", 400); }
    if (action === "client-ratings") return Response.json(await clientRatings(body.clientId, body.from, body.to), { headers: HEADERS });
    return Response.json(await opsInsights(action, body.staffId), { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
