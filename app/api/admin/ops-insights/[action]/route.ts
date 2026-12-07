import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { opsInsights } from "@/lib/server/ops-insights";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };

/** Ops Activity / Setup checklist / published agreements (admin, docs/contracts/ops-activity-setup.sql). Read only. */
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await context.params;
    enforceOrigin(request, "admin");
    return Response.json(await opsInsights(action), { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
