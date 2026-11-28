import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { adminStaffPhotos } from "@/lib/server/staff-photos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const HEADERS = { "Cache-Control": "private, no-store" };

/**
 * POST /api/admin/staff-photos: short-lived links to the Passport photographs of the staff the signed-in Admin may see
 * (docs/contracts/staff-photos.sql). Same-origin only; Admin session with AAL2. When the feature itself is not available
 * the answer is an empty list, never an error, so the screens keep showing initials.
 */
export async function POST(request: Request) {
  try {
    enforceOrigin(request, "admin");
    return Response.json({ ok: true, photos: await adminStaffPhotos() }, { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : null;
    if (!f) return Response.json({ ok: true, photos: [] }, { headers: HEADERS });
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
