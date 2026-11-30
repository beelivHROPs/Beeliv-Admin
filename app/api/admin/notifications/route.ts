import { notificationRoutes } from "@/lib/server/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/notifications[?before=ISO]: the signed-in HR / Ops user's own bell notifications, newest first.
 * POST /api/admin/notifications { ids?: uuid[] }: mark those read (no ids = all). Same-origin JSON, aal2 only.
 */
const routes = notificationRoutes("admin");
export const GET = routes.GET;
export const POST = routes.POST;
