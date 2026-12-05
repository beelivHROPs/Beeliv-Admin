import { readJson } from "@/lib/server/public-enquiries/handler";
import { AuthFailure, enforceOrigin } from "@/lib/server/auth/service";
import { RateFailure } from "@/lib/server/auth/rate";
import { adminApplicantProfile } from "@/lib/server/applicant-profile-view";

export const runtime = "nodejs";
const HEADERS = { "Cache-Control": "private, no-store" };

/** Applicant profile (docs/contracts/applicant-profile-views.sql). Same-origin JSON; the database decides access and fields. */
export async function POST(request: Request) {
  try {
    enforceOrigin(request, "admin");
    const input = (await readJson(request)) as Record<string, unknown> | null;
    return Response.json({ ok: true, profile: await adminApplicantProfile(input?.applicationId) }, { headers: HEADERS });
  } catch (error) {
    const f = error instanceof AuthFailure ? error : error instanceof RateFailure ? new AuthFailure("rate_limited", 429) : new AuthFailure("unavailable", 503);
    return Response.json({ ok: false, reason: f.code }, { status: f.status, headers: HEADERS });
  }
}
