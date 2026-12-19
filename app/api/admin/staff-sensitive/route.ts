import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { adminStaffProfile, adminStaffSensitiveMasks } from "@/lib/server/staff-sensitive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store" };

/** POST /api/admin/staff-sensitive { personId }: masked bank, NIN and next of kin for the Admin staff page. */
export async function POST(request: Request) {
  try {
    enforceOrigin(request, "admin");
    const body = (await request.json().catch(() => null)) as { personId?: unknown } | null;
    const [items, profile] = await Promise.all([adminStaffSensitiveMasks(body?.personId), adminStaffProfile(body?.personId).catch(() => ({ personal: [], work: [] }))]);
    return Response.json({ ok: true, items, profile }, { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
