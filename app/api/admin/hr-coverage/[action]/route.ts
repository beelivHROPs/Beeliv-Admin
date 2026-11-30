import { readJson } from "@/lib/server/public-enquiries/handler";
import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { hrCoverageAdmin } from "@/lib/server/ops/hr-coverage";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };

/** HR coverage: list, assign, unassign (docs/contracts/hr-assignments.sql). Same-origin JSON only; the database re-checks permission (hr.assign), officer and client. */
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await context.params;
    enforceOrigin(request, "admin");
    const input = await readJson(request).catch(() => { throw new AuthFailure("invalid_request"); });
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new AuthFailure("invalid_request");
    return Response.json(await hrCoverageAdmin(action, input as Record<string, unknown>), { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
