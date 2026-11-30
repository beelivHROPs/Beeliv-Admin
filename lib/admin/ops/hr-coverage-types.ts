/**
 * HR coverage (docs/contracts/hr-assignments.sql): which HR Officer looks after which client, and the strict projection
 * of hr_coverage_list's json. Pure (no React, no fetch, relative imports only) so the server route and the browser share it.
 */
export interface CoverageOfficer {
  personId: string;
  name: string;
  email: string;
  /** How many clients this officer covers. */
  clients: number;
}
export interface CoverageOutlet {
  outletId: string;
  name: string;
}
export interface CoverageClientOfficer {
  personId: string;
  name: string;
  /** Outlet ids this officer covers at the client (empty when `allOutlets`). */
  outlets: string[];
  allOutlets: boolean;
}
export interface CoverageClient {
  clientId: string;
  name: string;
  outlets: CoverageOutlet[];
  staff: number;
  inCharge: { personId: string; name: string; since: string | null } | null;
  officers: CoverageClientOfficer[];
  openRequests: number;
  /** Client requests waiting more than 4 hours. */
  lateRequests: number;
}
export interface HrCoverage {
  /** Head of Operations only (permission hr.assign). Everyone else reads. */
  canAssign: boolean;
  officers: CoverageOfficer[];
  clients: CoverageClient[];
}
export interface HrAssignInput {
  clientId: string;
  personId: string;
  /** null = all outlets. */
  outletIds: string[] | null;
  inCharge: boolean;
  replace: boolean;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const str = (v: unknown, max = 300): string => (typeof v === "string" ? v.slice(0, max) : "");
const count = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, 2000) : []);

function projectOfficer(v: unknown): CoverageOfficer | null {
  const r = rec(v);
  const personId = str(r?.personId, 64);
  if (!r || !personId) return null;
  return { personId, name: str(r.name, 160) || "HR officer", email: str(r.email, 254), clients: count(r.clients) };
}
function projectClient(v: unknown): CoverageClient | null {
  const r = rec(v);
  const clientId = str(r?.clientId, 64);
  if (!r || !clientId) return null;
  const ic = rec(r.inCharge);
  return {
    clientId,
    name: str(r.name, 160) || "Client",
    outlets: list(r.outlets).map(rec).filter((o): o is Rec => !!o && !!str(o.outletId, 64)).map((o) => ({ outletId: str(o.outletId, 64), name: str(o.name, 160) || "Outlet" })),
    staff: count(r.staff),
    inCharge: ic && str(ic.personId, 64) ? { personId: str(ic.personId, 64), name: str(ic.name, 160) || "HR officer", since: str(ic.since, 40) || null } : null,
    officers: list(r.officers).map(rec).filter((o): o is Rec => !!o && !!str(o.personId, 64)).map((o) => ({
      personId: str(o.personId, 64),
      name: str(o.name, 160) || "HR officer",
      outlets: list(o.outlets).map((x) => str(x, 64)).filter(Boolean),
      allOutlets: o.allOutlets === true,
    })),
    openRequests: count(r.openRequests),
    lateRequests: count(r.lateRequests),
  };
}
export function projectCoverage(v: unknown): HrCoverage {
  const r = rec(v) ?? {};
  return {
    canAssign: r.canAssign === true,
    officers: list(r.officers).map(projectOfficer).filter((o): o is CoverageOfficer => !!o),
    clients: list(r.clients).map(projectClient).filter((c): c is CoverageClient => !!c),
  };
}

/** Clients with nobody in charge (the sidebar badge and the "No HR" chip). */
export const clientsWithoutHr = (c: HrCoverage | null): number => (c ? c.clients.filter((x) => !x.inCharge).length : 0);
