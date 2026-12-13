/** Browser side of /api/admin/ops-insights/* (docs/contracts/ops-activity-setup.sql). Read only. */
import { RestrictedError } from "../adapter";

export type Rec = Record<string, unknown>;
export const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
export const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function opsInsights(action: "activity" | "setup" | "agreements" | "staff-agreements" | "staff-activity" | "staff-personal", staffId?: string): Promise<Rec> {
  const res = await fetch(`/api/admin/ops-insights/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(staffId ? { staffId } : {}) }).catch(() => {
    throw new Error("We couldn't reach Beeliv. Check your connection and try again.");
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw new Error("This could not be loaded. Please try again.");
}

/** Client page > Performance: the client's ratings of their staff for a date range (live only). */
export async function clientRatings(clientId: string, from: string, to: string): Promise<Rec> {
  const res = await fetch("/api/admin/ops-insights/client-ratings", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, from, to }) }).catch(() => {
    throw new Error("We couldn't reach Beeliv. Check your connection and try again.");
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw new Error("This could not be loaded. Please try again.");
}
