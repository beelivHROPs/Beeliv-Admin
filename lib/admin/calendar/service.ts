/** CalendarService: the single door the hooks use. Adds NO business rules. Live deployments read real records (./live.ts). */
import type { CalendarAdapter } from "./adapter";
import { liveCalendarAdapter } from "./live";
import { mockCalendarAdapter } from "./mock";
import { teamAccessMode } from "../team-access/mode";
import { listPlans, planEvent, subscribePlans, type PlanSetup } from "./plans";
import type { CalendarData, CalendarEventType } from "./types";

const PLAN_TYPE: CalendarEventType = { id: "plan", label: "Plans", tone: "plum", movable: false };
/** Who can be added to a plan and which clients a plan can name (from the last calendar load). */
let planSetup: PlanSetup = { me: null, team: [], clients: [] };
export const getPlanSetup = () => planSetup;

export const calendarIsLive = () => teamAccessMode() === "live";
const adapter: CalendarAdapter = new Proxy({} as CalendarAdapter, {
  get: (_t, k) => ((calendarIsLive() ? liveCalendarAdapter : mockCalendarAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeCalendar: CalendarAdapter["subscribe"] = (l) => {
  const a = adapter.subscribe(l), b = subscribePlans(l);
  return () => {
    a();
    b();
  };
};
/** Records from each module plus the team's own plans. Plans that fail to load are left out; the rest still show. */
export const getCalendar: CalendarAdapter["getCalendar"] = async (r) => {
  const [data, plans] = await Promise.all([adapter.getCalendar(r), listPlans(r.from, r.to).catch(() => null)]);
  if (plans) planSetup = { me: plans.me, team: plans.team, clients: plans.clients };
  const out: CalendarData = { ...data, types: [...data.types.filter((t) => t.id !== "plan"), PLAN_TYPE], events: [...data.events, ...(plans?.items.map(planEvent) ?? [])] };
  if (plans?.me && !out.me.id) out.me = plans.me;
  return out;
};
export const moveCalendarEvent: CalendarAdapter["moveEvent"] = (id, s, e) => adapter.moveEvent(id, s, e);
