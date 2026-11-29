import { readJson } from "@/lib/server/public-enquiries/handler";
import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { payrollAdmin } from "@/lib/server/payroll/admin";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };

/** Admin Payroll: list, staff, save, status, remind, person, settings, settings-save, remove. Same-origin JSON only; the database re-checks permission, scope and state. */
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await context.params;
    enforceOrigin(request, "admin");
    const input = await readJson(request).catch(() => { throw new AuthFailure("invalid_request"); });
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new AuthFailure("invalid_request");
    return Response.json(await payrollAdmin(action, input as Record<string, unknown>), { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
