/**
 * HR coverage, PROTOTYPE source (teamAccessMode() !== "live"). In-memory sample clients and officers that follow the same
 * rules as docs/contracts/hr-assignments.sql (hr_coverage_list / hr_assign / hr_unassign), so the Assign HR sheet can be
 * tried end to end. Clients, outlets and the two officer names match lib/admin/staff/mock.ts. Never used on live.
 */
import { ExplainedError } from "../../shared/error-messages";
import { getAdminIdentity } from "./identity";
import { MOCK_CLIENTS, MOCK_OUTLETS } from "../staff/mock";
import type { CoverageClient, HrAssignInput, HrCoverage } from "./hr-coverage-types";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const OFFICERS = [
  { personId: "7d2c1f0e-0000-4000-8000-00000000a001", name: "Funke Sample", email: "funke.sample@example.com" },
  { personId: "7d2c1f0e-0000-4000-8000-00000000a002", name: "Kelechi Sample", email: "kelechi.sample@example.com" },
  { personId: "7d2c1f0e-0000-4000-8000-00000000a003", name: "Tola Sample", email: "tola.sample@example.com" },
];
const STAFF: Record<string, number> = { "c-demo-hotel": 14, "c-demo-lounge": 12, "c-demo-cafe": 6, "c-demo-events": 4 };
const REQUESTS: Record<string, [number, number]> = { "c-demo-hotel": [2, 1], "c-demo-lounge": [0, 0], "c-demo-cafe": [1, 1], "c-demo-events": [0, 0] };

type Scope = { personId: string; clientId: string; outletId: string | null };
let scopes: Scope[] = [
  { personId: OFFICERS[0].personId, clientId: "c-demo-hotel", outletId: null },
  { personId: OFFICERS[2].personId, clientId: "c-demo-hotel", outletId: "o-hotel-garki" },
  { personId: OFFICERS[1].personId, clientId: "c-demo-lounge", outletId: null },
];
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
let inCharge: Record<string, { personId: string; since: string }> = {
  "c-demo-hotel": { personId: OFFICERS[0].personId, since: daysAgo(64) },
  "c-demo-lounge": { personId: OFFICERS[1].personId, since: daysAgo(21) },
};

const officerOf = (id: string) => OFFICERS.find((o) => o.personId === id) ?? null;

function snapshot(): HrCoverage {
  const clients: CoverageClient[] = MOCK_CLIENTS.map((c) => {
    const mine = scopes.filter((s) => s.clientId === c.id);
    const people = [...new Set(mine.map((s) => s.personId))];
    const ic = inCharge[c.id];
    const icOfficer = ic ? officerOf(ic.personId) : null;
    const [open, late] = REQUESTS[c.id] ?? [0, 0];
    return {
      clientId: c.id,
      name: c.name,
      outlets: MOCK_OUTLETS.filter((o) => o.clientId === c.id).map((o) => ({ outletId: o.id, name: o.name })),
      staff: STAFF[c.id] ?? 0,
      inCharge: ic && icOfficer ? { personId: icOfficer.personId, name: icOfficer.name, since: ic.since } : null,
      officers: people.map((pid) => {
        const rows = mine.filter((s) => s.personId === pid);
        return { personId: pid, name: officerOf(pid)?.name ?? "HR officer", allOutlets: rows.some((s) => s.outletId === null), outlets: rows.flatMap((s) => (s.outletId ? [s.outletId] : [])) };
      }),
      openRequests: open,
      lateRequests: late,
    };
  });
  return {
    canAssign: getAdminIdentity() === "ops",
    officers: OFFICERS.map((o) => ({ ...o, clients: new Set(scopes.filter((s) => s.personId === o.personId).map((s) => s.clientId)).size })),
    clients,
  };
}

export async function mockListCoverage(): Promise<HrCoverage> {
  await sleep(250);
  return snapshot();
}

export async function mockAssignHr(input: HrAssignInput): Promise<void> {
  await sleep(350);
  if (getAdminIdentity() !== "ops") throw new ExplainedError("no_access");
  if (!MOCK_CLIENTS.some((c) => c.id === input.clientId)) throw new ExplainedError("not_found");
  if (!officerOf(input.personId)) throw new ExplainedError("not_an_officer");
  const outlets = MOCK_OUTLETS.filter((o) => o.clientId === input.clientId).map((o) => o.id);
  if (input.outletIds && (input.outletIds.length < 1 || input.outletIds.some((id) => !outlets.includes(id)))) throw new ExplainedError("invalid_request");
  const prev = inCharge[input.clientId];
  if (input.replace && prev && prev.personId !== input.personId) scopes = scopes.filter((s) => !(s.clientId === input.clientId && s.personId === prev.personId));
  scopes = scopes.filter((s) => !(s.clientId === input.clientId && s.personId === input.personId));
  const added: Scope[] = input.outletIds ? input.outletIds.map((outletId) => ({ personId: input.personId, clientId: input.clientId, outletId })) : [{ personId: input.personId, clientId: input.clientId, outletId: null }];
  scopes = [...scopes, ...added];
  if (input.inCharge) inCharge = { ...inCharge, [input.clientId]: { personId: input.personId, since: new Date().toISOString() } };
}

export async function mockUnassignHr(clientId: string, personId: string): Promise<void> {
  await sleep(300);
  if (getAdminIdentity() !== "ops") throw new ExplainedError("no_access");
  if (!officerOf(personId)) throw new ExplainedError("not_an_officer");
  scopes = scopes.filter((s) => !(s.clientId === clientId && s.personId === personId));
  if (inCharge[clientId]?.personId === personId) {
    const next = { ...inCharge };
    delete next[clientId];
    inCharge = next;
  }
}
