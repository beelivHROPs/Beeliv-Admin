"use client";

/**
 * Live data for the client page's Contacts, Compliance and Activity (lead 2026-12-13: "connect them"). No new
 * backend: each reads a source the app already has.
 *  - Contacts: this client's users from Team & Access (the access list filtered by client).
 *  - Compliance: staff document completion for the staff placed at this client (staff-documentation "completion").
 *  - Activity: one timeline from what is already recorded for this client: pay periods (created / sent / reported /
 *    paid / cancelled), jobs (posted / ended) and client requests in the Inbox.
 * Prototype (sample data) keeps the existing sample values; these hooks return null there.
 */
import { useEffect, useState } from "react";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { useAccessList } from "@/lib/admin/team-access/hooks";
import { useVacancies } from "@/lib/admin/vacancies/hooks";
import { useInboxList } from "@/lib/admin/inbox/hooks";
import { listPayroll } from "@/lib/admin/payroll/live";
import { formatNaira, type PayrollPeriod } from "@/lib/admin/payroll/types";
import type { ActivityEntry, ClientContact, ClientDetail } from "@/lib/admin/clients/types";
import type { VacancyRow } from "@/lib/admin/vacancies/types";

const isLive = () => teamAccessMode() === "live";

/** Client users (not deactivated) as contacts. Null on sample data or while loading. */
export function useLiveContacts(clientId: string, clientName: string): ClientContact[] | null {
  const live = isLive();
  const users = useAccessList("clients", { search: "", status: "", facet: live ? clientId : "__sample" });
  if (!live || !users.data) return null;
  // Only this client's own users: the access list holds every client's users (QA 2026-12-14: a test login showed on every client).
  const own = clientName.trim().toLowerCase();
  return users.data.rows
    .filter((u) => u.status !== "deactivated" && (u.clientNames ?? []).some((n) => n.trim().toLowerCase() === own))
    .map((u) => ({ id: u.id, name: u.name, title: `${u.roleLabel}${u.status === "active" ? "" : u.status === "invited" ? " · invited" : ` · ${u.status}`}`, email: u.email, phone: null }));
}

type Summary = { counted: number; verified: number; complete: boolean };
type Completion = { people: { personId: string; items: { state: string }[]; summary: Summary }[] };

async function completion(personIds: string[]): Promise<Completion["people"]> {
  const out: Completion["people"] = [];
  for (let i = 0; i < personIds.length; i += 50) {
    const res = await fetch("/api/admin/staff-documentation/completion", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ personIds: personIds.slice(i, i + 50) }),
    });
    const reply = (await res.json().catch(() => null)) as { ok?: unknown; value?: Completion } | null;
    if (!res.ok || reply?.ok !== true || !Array.isArray(reply.value?.people)) throw new Error("unavailable");
    out.push(...reply.value.people);
  }
  return out;
}

const ATTENTION = new Set(["available", "update-required", "rejected", "expired"]);

/** People whose documents are complete, of the staff placed here, and how many documents need HR. */
export function useLiveCompliance(c: ClientDetail): { state: "loading" | "error" | "ready"; value: ClientDetail["compliance"] } | null {
  const live = isLive();
  const ids = c.staff.map((s) => s.id).sort().join(",");
  const [got, setGot] = useState<{ key: string; state: "error" | "ready"; value: ClientDetail["compliance"] } | null>(null);
  useEffect(() => {
    if (!live || !ids) return;
    let on = true;
    completion(ids.split(","))
      .then((people) => {
        if (!on) return;
        const needAttention = people.reduce((n, p) => n + p.items.filter((it) => ATTENTION.has(it.state)).length, 0);
        setGot({ key: ids, state: "ready", value: { verified: people.filter((p) => p.summary.complete).length, total: people.length, needAttention } });
      })
      .catch(() => on && setGot({ key: ids, state: "error", value: null }));
    return () => {
      on = false;
    };
  }, [live, ids]);
  if (!live) return null;
  if (!ids) return { state: "ready", value: null };
  if (!got || got.key !== ids) return { state: "loading", value: null };
  return got;
}

/** One newest-first timeline for this client. Null on sample data. */
export function useLiveActivity(c: ClientDetail): { state: "loading" | "ready"; items: ActivityEntry[] } | null {
  const live = isLive();
  const jobs = useVacancies({ search: "", tab: "all", status: "", department: "", clientId: live ? c.id : "__sample", recruiterId: "", sort: "newest", page: 1, pageSize: 100 });
  const inbox = useInboxList();
  const [pay, setPay] = useState<PayrollPeriod[] | null>(null);
  useEffect(() => {
    if (!live) return;
    let on = true;
    listPayroll()
      .then((l) => on && setPay(l.items.filter((p) => p.clientId === c.id)))
      .catch(() => on && setPay([]));
    return () => {
      on = false;
    };
  }, [live, c.id]);
  if (!live) return null;
  if (jobs.status === "loading" || pay === null) return { state: "loading", items: [] };
  const items: ActivityEntry[] = [];
  for (const p of pay) {
    const what = `Pay period ${p.label}${p.outletName ? ` (${p.outletName})` : ""}`;
    if (p.sentAt) items.push({ id: `pay-sent-${p.id}`, actor: "Beeliv", at: p.sentAt, action: `${what} sent to the client · ${formatNaira(p.total)}` });
    if (p.reportedAt) items.push({ id: `pay-rep-${p.id}`, actor: c.name, at: p.reportedAt, action: `${what}: client reported payment` });
    if (p.paidAt) items.push({ id: `pay-paid-${p.id}`, actor: "Beeliv", at: p.paidAt, action: `${what} confirmed paid` });
    if (p.cancelledAt) items.push({ id: `pay-can-${p.id}`, actor: "Beeliv", at: p.cancelledAt, action: `${what} cancelled` });
  }
  for (const v of jobs.data?.rows ?? []) {
    if (v.postedAt) items.push({ id: `job-post-${v.id}`, actor: v.recruiter?.name ?? "Beeliv", at: v.postedAt, action: `Job posted: ${v.title}${v.outlet ? ` (${v.outlet.name})` : ""}` });
    if (v.endedAt) items.push({ id: `job-end-${v.id}`, actor: "Beeliv", at: v.endedAt, action: `Job ended: ${v.title}` });
  }
  for (const k of inbox.data?.cases ?? []) {
    if (k.sender.kind === "client" && k.sender.organisation === c.name) items.push({ id: `case-${k.id}`, actor: k.sender.name, at: k.lastActivityAt, action: `${k.category === "workforce-request" ? "Staff request" : "Message"}: ${k.subject}` });
  }
  items.sort((a, b) => b.at.localeCompare(a.at));
  return { state: "ready", items: items.slice(0, 60) };
}

/**
 * Live open jobs (lead 2026-12-13: "0 open vacancies" was hard-coded on live). Read from the same jobs list as the
 * Jobs tab, "Open" filter. clientId "" = every client (list pages). Null on sample data or while loading (keep the record's own).
 */
export function useLiveOpenJobs(clientId: string): { total: number; client: (id: string) => number; outlet: (id: string) => number; rows: VacancyRow[] } | null {
  const live = isLive();
  const jobs = useVacancies({ search: "", tab: "open", status: "", department: "", clientId: live ? clientId : "__sample", recruiterId: "", sort: "newest", page: 1, pageSize: 100 });
  if (!live || !jobs.data) return null;
  const rows = jobs.data.rows.filter((v) => v.status === "published" || v.status === "closing-soon");
  return { total: rows.length, rows, client: (id) => rows.filter((v) => v.client.id === id).length, outlet: (id) => rows.filter((v) => v.outlet?.id === id).length };
}
