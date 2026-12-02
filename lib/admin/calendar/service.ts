/** CalendarService: the single door the hooks use. Adds NO business rules. Live deployments read real records (./live.ts). */
import type { CalendarAdapter } from "./adapter";
import { liveCalendarAdapter } from "./live";
import { mockCalendarAdapter } from "./mock";
import { teamAccessMode } from "../team-access/mode";

export const calendarIsLive = () => teamAccessMode() === "live";
const adapter: CalendarAdapter = new Proxy({} as CalendarAdapter, {
  get: (_t, k) => ((calendarIsLive() ? liveCalendarAdapter : mockCalendarAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeCalendar: CalendarAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const getCalendar: CalendarAdapter["getCalendar"] = (r) => adapter.getCalendar(r);
export const moveCalendarEvent: CalendarAdapter["moveEvent"] = (id, s, e) => adapter.moveEvent(id, s, e);
