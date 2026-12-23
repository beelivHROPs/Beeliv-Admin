/**
 * LIVE Calendar: the approved Calendar screens on real records the signed-in person may already see. Nothing new is stored:
 * each source is read through its own live module (which re-checks role and scope on the server):
 *   interviews (recruitment), published shifts (workforce attendance), approved and waiting leave, job closing dates,
 *   and offer start dates. A source that fails or is switched off is simply left out; the rest still show.
 * Moving an event is done in its own module (Interviews, Scheduling), so nothing is movable here.
 */
import type { CalendarAdapter } from "./adapter";
import type { CalendarData, CalendarEvent, CalendarEventType, CalendarRange } from "./types";
import { listInterviews } from "../interviews/service";
import { listAttendance, listLeave } from "../workforce/service";
import { listVacancies } from "../vacancies/service";
import { listOffers } from "../offers/service";

const TYPES: CalendarEventType[] = [
  { id: "interview", label: "Interviews", tone: "violet", movable: false },
  { id: "shift", label: "Shifts", tone: "green", movable: false },
  { id: "leave", label: "Leave", tone: "amber", movable: false },
  { id: "vacancy", label: "Job closing", tone: "gold", movable: false },
  { id: "start", label: "New starters", tone: "teal", movable: false },
];

/** Lagos is UTC+1 all year. */
const lagosDay = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);
const at = (day: string, clock: string) => `${day}T${clock.slice(0, 5)}:00+01:00`;
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const allDay = (from: string, to: string) => ({ start: `${from}T00:00:00+01:00`, end: `${nextDay(to)}T00:00:00+01:00`, allDay: true });
const safe = async <T,>(work: () => Promise<T[]>): Promise<T[]> => {
  try {
    return await work();
  } catch {
    return [];
  }
};

async function interviews(range: CalendarRange): Promise<CalendarEvent[]> {
  const page = await listInterviews({ search: "", tab: "all", stageId: "", vacancyId: "", interviewerId: "", range: { from: range.from, to: range.to }, sort: "soonest", page: 1, pageSize: 500 });
  return page.rows.filter((r) => r.at).map((r) => ({
    id: `interview:${r.id}`, typeId: "interview", title: `Interview: ${r.candidateName}`, subtitle: `${r.vacancy} · ${r.client}`,
    start: r.at as string, end: new Date(Date.parse(r.at as string) + (r.durationMins || 30) * 60_000).toISOString(),
    people: r.interviewer ? [{ id: r.interviewer.id, name: r.interviewer.name }] : [], status: r.status === "scheduled" ? "Booked" : String(r.status),
    href: `/admin/recruitment/interviews/${r.id}`, hrefLabel: "Open interview",
    details: [...(r.location ? [{ label: "Where", value: r.location }] : []), ...(r.interviewer ? [{ label: "Interviewer", value: r.interviewer.name }] : [])],
  }));
}

/** The attendance reader takes at most 62 days per call, and the month view asks for about 90, so read it in 31-day pieces. */
async function shiftRows(from: string, to: string) {
  const pieces: [string, string][] = [];
  for (let start = from; start <= to; ) {
    let end = start;
    for (let i = 0; i < 30 && end < to; i++) end = nextDay(end);
    pieces.push([start, end]);
    start = nextDay(end);
  }
  const pages = await Promise.all(pieces.map(([f, t]) => listAttendance({ search: "", tab: "all", from: f, to: t, clientId: "", outletId: "", pageSize: 3000 })));
  return pages.flatMap((page) => page.rows);
}

async function shifts(from: string, to: string): Promise<CalendarEvent[]> {
  const rows = await shiftRows(from, to);
  return rows.filter((r) => r.shiftStart && !r.id.startsWith("leave:")).map((r) => {
    const end = r.shiftEnd && r.shiftEnd <= r.shiftStart ? at(nextDay(r.date), r.shiftEnd) : at(r.date, r.shiftEnd || r.shiftStart);
    return {
      id: `shift:${r.id}`, typeId: "shift", title: r.staff.name, subtitle: `${r.role} · ${r.outlet}`, start: at(r.date, r.shiftStart), end,
      people: [{ id: r.staff.id, name: r.staff.name }], client: r.clientId ? { id: r.clientId, name: r.client } : null,
      status: r.status === "on-leave" ? "On leave" : r.checkIn ? "Checked in" : r.status === "absent" ? "Absent" : r.status === "late" ? "Late" : "Scheduled",
      attention: r.status === "absent", href: `/admin/workforce/attendance/${r.id}`, hrefLabel: "Open attendance",
    };
  });
}

async function leave(from: string, to: string): Promise<CalendarEvent[]> {
  const [approved, waiting] = await Promise.all(
    (["approved", "pending"] as const).map((tab) => safe(async () => (await listLeave({ search: "", tab, clientId: "", outletId: "", type: "", pageSize: 1000 })).rows)),
  );
  return [...approved, ...waiting].filter((l) => l.endDate >= from && l.startDate <= to).map((l) => ({
    id: `leave:${l.id}`, typeId: "leave", title: `${l.type}: ${l.staff.name}`, subtitle: l.outlet ? `${l.outlet} · ${l.client}` : l.client,
    ...allDay(l.startDate, l.endDate), people: [{ id: l.staff.id, name: l.staff.name }], client: l.clientId ? { id: l.clientId, name: l.client } : null,
    status: l.status === "pending" ? "Waiting for a decision" : "Approved", attention: l.status === "pending",
    href: `/admin/workforce/leave?open=${encodeURIComponent(l.id)}&tab=${l.status}`, hrefLabel: "Open leave request",
    details: [{ label: "Days", value: String(l.days) }],
  }));
}

async function vacancies(from: string, to: string): Promise<CalendarEvent[]> {
  // Jobs read real records only when the jobs switch is on (same check as Home and the Jobs page); otherwise the jobs service
  // would answer with its sample fixture, and sample data never shows on live.
  if (process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED !== "true") return [];
  const page = await listVacancies({ search: "", tab: "open", status: "", department: "", clientId: "", recruiterId: "", sort: "closing", page: 1, pageSize: 300 });
  return page.rows.filter((v) => v.closesOn && v.closesOn >= from && v.closesOn <= to).map((v) => ({
    id: `vacancy:${v.id}`, typeId: "vacancy", title: `Closes: ${v.title}`, subtitle: v.outlet ? `${v.outlet.name} · ${v.client.name}` : v.client.name, ...allDay(v.closesOn, v.closesOn),
    client: v.client.id ? { id: v.client.id, name: v.client.name } : null, status: "Applications close", href: `/admin/recruitment/vacancies/${v.id}`, hrefLabel: "Open job",
  }));
}

async function starters(from: string, to: string): Promise<CalendarEvent[]> {
  const page = await listOffers({ search: "", tab: "all", clientId: "", vacancyId: "" });
  return page.rows.filter((o) => (o.status === "accepted" || o.status === "sent" || o.status === "viewed") && o.startDate >= from && o.startDate <= to).map((o) => ({
    id: `start:${o.id}`, typeId: "start", title: `${o.status === "accepted" ? "Starts" : "Offered start"}: ${o.applicant.name}`, subtitle: `${o.role} · ${o.outlet}, ${o.client}`,
    ...allDay(o.startDate, o.startDate), people: [{ id: o.applicant.id, name: o.applicant.name }], client: { id: o.clientId, name: o.client },
    status: o.status === "accepted" ? "Offer accepted" : "Offer waiting for an answer", href: `/admin/recruitment/offers/${o.id}`, hrefLabel: "Open offer",
  }));
}

export const liveCalendarAdapter: CalendarAdapter = {
  subscribe: () => () => {},
  async getCalendar(range): Promise<CalendarData> {
    const from = lagosDay(range.from), to = lagosDay(new Date(Date.parse(range.to) - 1).toISOString());
    const groups = await Promise.all([safe(() => interviews(range)), safe(() => shifts(from, to)), safe(() => leave(from, to)), safe(() => vacancies(from, to)), safe(() => starters(from, to))]);
    const events = groups.flat();
    const clients = new Map<string, string>();
    const people = new Map<string, string>();
    for (const e of events) {
      if (e.client) clients.set(e.client.id, e.client.name);
      for (const p of e.people ?? []) people.set(p.id, p.name);
    }
    const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
    return {
      types: TYPES, events,
      facets: { clients: [...clients].map(([id, name]) => ({ id, name })).sort(byName), people: [...people].map(([id, name]) => ({ id, name })).sort(byName) },
      me: { id: "", name: "You" },
    };
  },
  moveEvent: async () => {
    throw new Error("Change this in its own page: Interviews for interviews, Scheduling for shifts.");
  },
};
