import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { formsAdmin, readFormsJson } from "@/lib/server/forms";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };

/** Tests & forms, Admin (docs/contracts/forms.sql). Same-origin JSON only; the database re-checks permission, scope, audience and state. */
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await context.params;
    enforceOrigin(request, "admin");
    const input = await readFormsJson(request);
    return Response.json(await formsAdmin(action, input), { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
