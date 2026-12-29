import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { adminStaffBankDetails } from "@/lib/server/staff-sensitive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store" };

/** POST /api/admin/payroll-bank { personIds }: saved bank accounts of the staff on a pay period, for the Admin payroll page. */
export async function POST(request: Request) {
  try {
    enforceOrigin(request, "admin");
    const body = (await request.json().catch(() => null)) as { personIds?: unknown } | null;
    const items = await adminStaffBankDetails(body?.personIds);
    if (!items) return Response.json({ ok: false, reason: "unavailable" }, { status: 503, headers: HEADERS });
    return Response.json({ ok: true, items }, { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
