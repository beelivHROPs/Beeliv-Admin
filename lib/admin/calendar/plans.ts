/**
 * Calendar plans (docs/contracts/calendar-plans.sql): meetings, client visits, training, follow-ups and reminders the Admin
 * team plans ahead. Live: /api/admin/plans/* (the database decides who sees and changes what). Localhost preview: kept in
 * memory only, so the prototype still works without a backend.
 */
import { errorFromReply, networkError } from "../../shared/error-messages";
import { RestrictedError } from "../adapter";
import { teamAccessMode } from "../team-access/mode";
import type { CalendarEvent } from "./types";

export type PlanKind = "meeting" | "client_visit" | "training" | "follow_up" | "reminder" | "other";
export const PLAN_KINDS: { value: PlanKind; label: string }[] = [
  { value: "meeting", label: "Meeting" },
  { value: "client_visit", label: "Client visit" },
  { value: "training", label: "Training" },
  { value: "follow_up", label: "Follow-up" },
  { value: "reminder", label: "Reminder" },
  { value: "other", label: "Other" },
];
export const planKindLabel = (k: string) => PLAN_KINDS.find((x) => x.value === k)?.label ?? "Plan";

export interface NamedRef {
  id: string;
  name: string;
}
export interface Plan {
  id: string;
  revision: number;
  title: string;
  kind: PlanKind;
  start: string;
  end: string;
  allDay: boolean;
  client: NamedRef | null;
  outlet: NamedRef | null;
  location: string;
  notes: string;
  canEdit: boolean;
  createdBy: NamedRef | null;
  people: NamedRef[];
}
export interface PlanInput {
  title: string;
  kind: PlanKind;
  start: string;
  end: string;
  allDay: boolean;
  clientId: string;
  outletId: string;
  location: string;
  notes: string;
  people: string[];
}
export interface PlanSetup {
  me: NamedRef | null;
  team: NamedRef[];
  clients: (NamedRef & { outlets: NamedRef[] })[];
}
export interface PlansPage extends PlanSetup {
  items: Plan[];
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const ref = (v: unknown): NamedRef | null => (str(rec(v).id) ? { id: str(rec(v).id), name: str(rec(v).name) } : null);
const refs = (v: unknown): NamedRef[] => (Array.isArray(v) ? v.map(ref).filter((x): x is NamedRef => !!x) : []);

const live = () => teamAccessMode() === "live";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const subscribePlans = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const REASON: Record<string, string> = {
  stale: "Someone changed this plan. Close it and open it again.",
  incomplete: "Add a title, and make sure the end is after the start.",
  invalid_request: "Check the details and try again.",
  not_found: "This plan was cancelled or you can no longer see it.",
  unavailable: "This could not be completed. Please try again.",
};
async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/plans/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "forbidden", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw errorFromReply(j, undefined, REASON);
}

function toPlan(v: unknown): Plan {
  const p = rec(v);
  return {
    id: str(p.id), revision: Number(p.revision) || 1, title: str(p.title), kind: (str(p.kind) || "other") as PlanKind, start: str(p.start), end: str(p.end), allDay: p.allDay === true,
    client: ref(p.client), outlet: ref(p.outlet), location: str(p.location), notes: str(p.notes), canEdit: p.canEdit === true, createdBy: ref(p.createdBy), people: refs(p.people),
  };
}

/* ---- localhost preview (memory only) ---- */
const PREVIEW_ME: NamedRef = { id: "7d2c1f0e-0000-4000-8000-00000000a001", name: "Funke Sample" };
const PREVIEW_TEAM: NamedRef[] = [PREVIEW_ME, { id: "7d2c1f0e-0000-4000-8000-00000000a002", name: "Kelechi Sample" }];
let preview: Plan[] = [];
/** Plans from the last load, so a "?plan=id" link can open one without another request. */
const known = new Map<string, Plan>();
export const knownPlan = (id: string) => known.get(id) ?? null;

export async function listPlans(from: string, to: string): Promise<PlansPage> {
  const page = await (async (): Promise<PlansPage> => {
    if (!live()) return { me: PREVIEW_ME, team: PREVIEW_TEAM, clients: [], items: preview.filter((p) => p.start < to && p.end > from) };
    const j = await call("list", { from, to });
    const clients = (Array.isArray(j.clients) ? j.clients : []).map((c) => ({ id: str(rec(c).id), name: str(rec(c).name), outlets: refs(rec(c).outlets) }));
    return { me: ref(j.me), team: refs(j.team), clients, items: (Array.isArray(j.items) ? j.items : []).map(toPlan) };
  })();
  for (const p of page.items) known.set(p.id, p);
  return page;
}

export async function savePlan(input: PlanInput, existing?: Plan | null): Promise<Plan> {
  if (!live()) {
    const named = (ids: string[]) => PREVIEW_TEAM.filter((t) => ids.includes(t.id));
    const plan: Plan = { id: existing?.id ?? `preview-${Date.now()}`, revision: (existing?.revision ?? 0) + 1, title: input.title.trim(), kind: input.kind, start: input.start, end: input.end, allDay: input.allDay,
      client: null, outlet: null, location: input.location.trim(), notes: input.notes.trim(), canEdit: true, createdBy: PREVIEW_ME, people: named(input.people) };
    preview = [...preview.filter((p) => p.id !== plan.id), plan];
    emit();
    return plan;
  }
  const j = await call("save", { id: existing?.id ?? null, revision: existing?.revision ?? null, plan: { ...input, clientId: input.clientId || null, outletId: input.outletId || null } });
  emit();
  return toPlan(j.item);
}

export async function cancelPlan(plan: Plan): Promise<void> {
  if (!live()) preview = preview.filter((p) => p.id !== plan.id);
  else await call("cancel", { id: plan.id, revision: plan.revision });
  emit();
}

/** A plan as a calendar event. The link reopens it on the Calendar (?plan=id). */
export function planEvent(p: Plan): CalendarEvent {
  const where = [p.outlet?.name, p.client?.name, p.location].filter(Boolean).join(" · ");
  return {
    id: `plan:${p.id}`, typeId: "plan", title: p.title, subtitle: [planKindLabel(p.kind), where].filter(Boolean).join(" · "), start: p.start, end: p.end, allDay: p.allDay,
    people: p.people, client: p.client, status: planKindLabel(p.kind), href: `/admin/calendar?plan=${encodeURIComponent(p.id)}`, hrefLabel: p.canEdit ? "Open plan" : "View plan",
    details: [...(p.location ? [{ label: "Where", value: p.location }] : []), ...(p.notes ? [{ label: "Notes", value: p.notes }] : []), ...(p.createdBy ? [{ label: "Planned by", value: p.createdBy.name }] : [])],
  };
}
