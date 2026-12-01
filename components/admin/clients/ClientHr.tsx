"use client";

/**
 * Who looks after a client (or one outlet), from HR coverage (lib/admin/ops/hr-coverage.ts), so the client and outlet pages
 * always agree with the HR coverage page. The Head of Operations assigns from here with the same approved panel
 * (ClientCoverageSheet); the database re-checks hr.assign on every write. Everyone else only reads.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { ClientCoverageSheet } from "@/components/admin/ops/coverage/ClientCoverageSheet";
import { useHrCoverage, type HrCoverage } from "@/lib/admin/ops/hr-coverage";
import type { LoadStatus } from "@/lib/admin/types";

export { useHrCoverage };

type Person = { id: string; name: string };
export type HrState = { data: HrCoverage | null; status: LoadStatus };

/** The officers covering a client, HR in charge first; with `outletId`, only those covering that outlet. Null = not known. */
export function hrPeople(live: HrState, clientId: string, outletId?: string): (Person & { primary: boolean })[] | null {
  const client = live.data?.clients.find((c) => c.clientId === clientId);
  if (!client) {
    // An HR officer cannot read the whole coverage list, but only ever sees the clients they cover themselves.
    if (live.status === "restricted") return [{ id: "you", name: "You", primary: false }];
    // A client that is not active yet is not in the list: nobody is assigned. Otherwise still loading, or it failed.
    return live.data ? [] : null;
  }
  const covering = client.officers.filter((o) => !outletId || o.allOutlets || o.outlets.includes(outletId));
  const sorted = [...covering].sort((a, b) => Number(b.personId === client.inCharge?.personId) - Number(a.personId === client.inCharge?.personId));
  return sorted.map((o) => ({ id: o.personId, name: o.name, primary: o.personId === client.inCharge?.personId }));
}

/** Same people in the shape the rows and headers already use. While unknown it shows a dash, never a false "No HR assigned". */
export function hrOf(live: HrState, clientId: string, outletId?: string): { primary: Person | null; additional: number } {
  const people = hrPeople(live, clientId, outletId);
  if (!people) return { primary: { id: "", name: "Not available" }, additional: 0 };
  return { primary: people[0] ? { id: people[0].id, name: people[0].name } : null, additional: Math.max(0, people.length - 1) };
}

type Details = { email: string; clients: number; scope: string; since: string | null };
type HrCtx = { canAssign: boolean; available: boolean; open: () => void; details: (personId: string) => Details | null };
const Ctx = createContext<HrCtx>({ canAssign: false, available: false, open: () => {}, details: () => null });
export const useClientHr = () => useContext(Ctx);

/** Wraps a client or outlet page: provides "Assign HR" to its header and card, and shows the panel. */
export function ClientHrProvider({ live, clientId, children }: { live: HrState; clientId: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  const client = live.data?.clients.find((c) => c.clientId === clientId);
  const details = (personId: string): Details | null => {
    const o = client?.officers.find((x) => x.personId === personId);
    if (!client || !o) return null;
    const who = live.data?.officers.find((x) => x.personId === personId);
    const outlets = o.outlets.map((id) => client.outlets.find((x) => x.outletId === id)?.name ?? "Outlet");
    return { email: who?.email ?? "", clients: who?.clients ?? 0, scope: o.allOutlets || outlets.length === 0 ? "All outlets" : outlets.join(", "), since: client.inCharge?.personId === personId ? client.inCharge.since : null };
  };
  return (
    <Ctx.Provider value={{ canAssign: live.data?.canAssign === true, available: !!client, open: () => setOpened(true), details }}>
      {children}
      {opened && client && live.data ? <ClientCoverageSheet client={client} coverage={live.data} onClose={() => setOpened(false)} /> : null}
    </Ctx.Provider>
  );
}

/** Head of Operations only. Closed until the client is active, because the database refuses it before then. */
export function AssignHrButton({ hasHr, className = "ap-btn ap-btn-s h-12 px-5 text-[15px] font-semibold" }: { hasHr: boolean; className?: string }) {
  const { canAssign, available, open } = useContext(Ctx);
  if (!canAssign) return null;
  return (
    <button type="button" disabled={!available} title={available ? undefined : "HR can be assigned once the client is active"} onClick={open} className={className}>
      {hasHr ? "Change HR" : "Assign HR"}
    </button>
  );
}
