/**
 * Admin Payroll, PROTOTYPE ONLY: in-memory sample pay periods so the local preview shows the real Payroll screens.
 * Never used on live (lib/admin/payroll/live.ts picks this only when teamAccessMode() !== "live").
 *
 * Clients, outlets and staff ids/names match the other Admin mocks (lib/admin/staff/mock.ts, lib/admin/workforce/mock.ts),
 * so the staff record Payroll tab lines up with the Staff directory. Every amount is a SAMPLE figure.
 * Errors are thrown as ExplainedError(code) with the same codes as the server; live.ts adds the payroll wording.
 */
import { ExplainedError } from "../../shared/error-messages";
import { getAdminIdentity, type AdminIdentityId } from "../ops/identity";
import { clientVisible, MOCK_CLIENTS, MOCK_OUTLETS } from "../staff/mock";
import {
  sumKobo, type PayrollBankDetail, type PayrollEvent, type PayrollLine, type PayrollList, type PayrollPeriod, type PayrollRemoveResult, type PayrollSaveInput,
  type PayrollSettings, type PayrollSettingsInput, type PayrollStaffOption, type PayrollStatus, type PersonPayrollRow,
} from "./types";

type PlacementChoice = { id: string; name: string; outlets: { id: string; name: string }[] };

/** id, name, role, outlet (ids and names match lib/admin/staff/mock.ts SEEDS; the suspended person is left out). */
const STAFF: [string, string, string, string][] = [
  ["s-001", "Folake Sample", "Commis Chef", "o-lounge-vi"],
  ["s-002", "Tola Sample", "Floor Supervisor", "o-hotel-main"],
  ["s-003", "Adaeze Sample", "Waiter / Waitress", "o-hotel-main"],
  ["s-004", "Babatunde Sample", "Bar Attendant", "o-lounge-vi"],
  ["s-005", "Chiamaka Sample", "Front Desk Officer", "o-hotel-main"],
  ["s-006", "Damilola Sample", "Commis Chef", "o-hotel-garki"],
  ["s-007", "Efe Sample", "Waiter / Waitress", "o-hotel-garki"],
  ["s-008", "Funmi Sample", "Steward", "o-hotel-main"],
  ["s-009", "Goodness Sample", "Bar Attendant", "o-lounge-vi"],
  ["s-011", "Ireti Sample", "Front Desk Officer", "o-hotel-garki"],
  ["s-012", "Jide Sample", "Floor Supervisor", "o-lounge-vi"],
  ["s-013", "Kehinde Sample", "Commis Chef", "o-hotel-main"],
  ["s-014", "Lola Sample", "Waiter / Waitress", "o-hotel-main"],
  ["s-015", "Mustapha Sample", "Steward", "o-hotel-garki"],
  ["s-016", "Nneka Sample", "Bar Attendant", "o-hotel-main"],
  ["s-017", "Oluwaseun Sample", "Front Desk Officer", "o-lounge-vi"],
  ["s-018", "Patience Sample", "Waiter / Waitress", "o-hotel-garki"],
  ["s-019", "Rasheed Sample", "Commis Chef", "o-lounge-vi"],
  ["s-020", "Simi Sample", "Floor Supervisor", "o-hotel-garki"],
  ["s-021", "Taiwo Sample", "Steward", "o-lounge-vi"],
];
const BASE_PAY: Record<string, number> = {
  "Floor Supervisor": 320_000,
  "Front Desk Officer": 230_000,
  "Commis Chef": 250_000,
  "Bar Attendant": 200_000,
  "Waiter / Waitress": 180_000,
  Steward: 160_000,
};
const WHO: Record<AdminIdentityId, string> = { "hr-officer": "Funke Sample", "hr-officer-none": "Funke Sample", "hr-manager": "Ifeoma Sample", ops: "Adaeze Sample" };
const me = () => WHO[getAdminIdentity()] ?? "Funke Sample";
const CLIENT_USER = "Amina Sample";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pad = (n: number) => String(n).padStart(2, "0");
const lagosToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const isoOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoOf(d);
};
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
/** A timestamp N days from today at a Lagos clock time (Lagos is UTC+1). */
const stamp = (dayOffset: number, hhmm = "10:00") => new Date(`${addDays(lagosToday(), dayOffset)}T${hhmm}:00+01:00`).toISOString();
/** Month `k` months from the current Lagos month: label + first/last day. */
function month(k: number) {
  const [y, m] = lagosToday().split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + k, 1, 12));
  const last = new Date(Date.UTC(y, m + k, 0, 12));
  return { label: `${MONTHS[first.getUTCMonth()]} ${first.getUTCFullYear()}`, start: isoOf(first), end: isoOf(last) };
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const outletOf = (id: string | null) => MOCK_OUTLETS.find((o) => o.id === id) ?? null;
const clientOf = (id: string) => MOCK_CLIENTS.find((c) => c.id === id) ?? null;
const staffOf = (id: string) => STAFF.find((s) => s[0] === id) ?? null;
const staffFor = (clientId: string, outletId: string | null) => STAFF.filter((s) => outletOf(s[3])?.clientId === clientId && (!outletId || s[3] === outletId));

type Stored = Omit<PayrollPeriod, "shownStatus" | "daysLate" | "staffPay" | "total" | "staffCount" | "payTo">;

/** The sample Beeliv payment account (payroll_settings). Only the Head of Operations identity may edit it. */
let account: Omit<PayrollSettings, "canEdit"> = {
  bankName: "Sample Bank Plc", accountName: "Beeliv Hospitality Ltd (sample)", accountNumber: "0123456789",
  note: "Use the pay period reference as the transfer narration.", updatedAt: "2026-11-02T09:00:00.000Z", updatedBy: "Adaeze Sample",
};
let seq = 0;
let periods: Stored[] | null = null;

function lineFor(personId: string, days: number | null, amount: number): PayrollLine {
  const s = staffOf(personId);
  return { id: `pl-${++seq}`, personId, placementId: `pa-${personId}`, name: s?.[1] ?? "Staff member", role: s?.[2] ?? "", days, amount, salary: amount, allowances: [], deductions: [], net: amount };
}
/** Sample pay for one person in one month: the role's base, nudged per person and month, in steps of ₦5,000. */
function sampleLine(s: [string, string, string, string], monthKey: string): PayrollLine {
  const h = hash(`${s[0]}|${monthKey}`);
  const salary = (BASE_PAY[s[2]] ?? 180_000) + ((h % 7) - 2) * 5_000;
  const l = lineFor(s[0], 22 + (h % 5), salary);
  // A few sample allowances / deductions so the breakdown columns show something.
  const allowances = h % 4 === 0 ? [{ reason: "Transport allowance", amount: 10_000 }] : [];
  const deductions = h % 6 === 0 ? [{ reason: "Lateness (3 days)", amount: 5_000 }] : [];
  const amount = salary + sumKobo(allowances.map((a) => a.amount));
  return { ...l, amount, salary, allowances, deductions, net: amount - sumKobo(deductions.map((d) => d.amount)) };
}
const ev = (action: string, at: string, by: string, note: string | null = null): PayrollEvent => ({ action, at, by, note });

function seed(): Stored[] {
  const cur = month(0), prev = month(-1), prev2 = month(-2);
  const today = lagosToday();
  const make = (n: number, outletId: string, m: { label: string; start: string; end: string }, status: PayrollStatus, dueDate: string, extra: Partial<Stored> = {}, history: PayrollEvent[] = []): Stored => {
    const o = outletOf(outletId)!;
    const lines = staffFor(o.clientId, outletId).map((s) => sampleLine(s, m.start));
    const fee = Math.round(sumKobo(lines.map((l) => l.net)) * 0.1);
    return {
      id: `pp-${pad(n)}`, reference: `BLV-PAY-PLACEHOLDER-${String(n).padStart(3, "0")}`, clientId: o.clientId, clientName: clientOf(o.clientId)?.name ?? "",
      outletId, outletName: o.name, label: m.label, periodStart: m.start, periodEnd: m.end, dueDate, status, fee, feePercent: 10, note: null, revision: 1 + history.length,
      sentAt: null, reportedAt: null, paidAt: null, lastReminderAt: null, cancelledAt: null, cancelReason: null, lines, history, ...extra,
    };
  };
  const paidFlow = (createdAgo: number, paidAgo: number): Partial<Stored> & { history: PayrollEvent[] } => {
    const sent = stamp(-createdAgo + 1, "11:20"), reported = stamp(-paidAgo - 1, "15:05"), paid = stamp(-paidAgo, "09:40");
    return { sentAt: sent, reportedAt: reported, paidAt: paid, history: [ev("created", stamp(-createdAgo, "10:05"), me()), ev("sent", sent, me()), ev("reported", reported, CLIENT_USER), ev("paid", paid, me())] };
  };
  // The due period falls in the current month when it can, so "Due this month" has a figure.
  const p5 = paidFlow(26, 9), p6 = paidFlow(55, 30), p7 = paidFlow(56, 31), p8 = paidFlow(57, 33);
  const can9Sent = stamp(-20, "10:15"), can9 = stamp(-15, "14:20");
  const cancelReason = "Raised for the wrong outlet. Replaced by the Main building period.";
  const due2Sent = stamp(-2, "12:10"), due3Sent = stamp(-18, "11:00"), remind3 = stamp(-1, "09:15"), rep4Sent = stamp(-12, "10:30"), rep4 = stamp(-1, "16:45");
  return [
    make(1, "o-hotel-main", cur, "draft", addDays(today, 8), {}, [ev("created", stamp(0, "08:50"), me())]),
    make(2, "o-lounge-vi", cur, "due", cur.end > today ? cur.end : addDays(today, 3), { sentAt: due2Sent }, [ev("created", stamp(-3, "14:00"), me()), ev("sent", due2Sent, me())]),
    make(3, "o-hotel-garki", prev, "due", addDays(today, -6), { sentAt: due3Sent, lastReminderAt: remind3 }, [ev("created", stamp(-19, "13:30"), me()), ev("sent", due3Sent, me()), ev("auto_reminder", stamp(-6, "08:00"), "Beeliv"), ev("reminder", remind3, me())]),
    make(4, "o-hotel-main", prev, "reported", addDays(today, -2), { sentAt: rep4Sent, reportedAt: rep4 }, [ev("created", stamp(-13, "09:00"), me()), ev("sent", rep4Sent, me()), ev("reported", rep4, CLIENT_USER)]),
    make(5, "o-lounge-vi", prev, "paid", addDays(today, -10), { ...p5, note: "Includes two extra evening shifts in the second week." }, p5.history),
    make(6, "o-hotel-garki", prev2, "paid", addDays(today, -32), p6, p6.history),
    make(7, "o-hotel-main", prev2, "paid", addDays(today, -33), p7, p7.history),
    make(8, "o-lounge-vi", prev2, "paid", addDays(today, -35), p8, p8.history),
    make(9, "o-hotel-garki", prev, "cancelled", addDays(today, -4), { sentAt: can9Sent, cancelledAt: can9, cancelReason }, [ev("created", stamp(-21, "09:30"), me()), ev("sent", can9Sent, me()), ev("cancelled", can9, me(), cancelReason)]),
  ];
}
const store = () => (periods ??= seed());

/** The stored period plus everything the server computes (overdue, days late, totals). */
function view(p: Stored): PayrollPeriod {
  const today = lagosToday();
  const late = p.status === "due" ? Math.max(0, daysBetween(p.dueDate, today)) : 0;
  const staffPay = sumKobo(p.lines.map((l) => l.net));
  return structuredClone({
    ...p,
    shownStatus: late > 0 ? "overdue" : p.status,
    daysLate: late,
    staffPay,
    total: sumKobo([staffPay, p.fee]),
    staffCount: new Set(p.lines.map((l) => l.personId)).size,
    payTo: account.accountNumber ? { bankName: account.bankName ?? "", accountName: account.accountName ?? "", accountNumber: account.accountNumber, note: account.note } : null,
    history: [...p.history].sort((a, b) => b.at.localeCompare(a.at)),
  });
}
const visible = (p: Stored) => {
  const c = clientOf(p.clientId);
  return !c || clientVisible(c);
};
function find(id: string): Stored {
  const p = store().find((x) => x.id === id);
  if (!p || !visible(p)) throw new ExplainedError("not_found");
  return p;
}

export async function mockListPayroll(): Promise<PayrollList> {
  await sleep(250);
  const items = store().filter(visible).map(view).sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  return { canManage: true, canRemind: true, items };
}

export async function mockPayrollStaff(clientId: string, outletId: string | null): Promise<PayrollStaffOption[]> {
  await sleep(150);
  const c = clientOf(clientId);
  if (!c || !clientVisible(c)) throw new ExplainedError("not_found");
  return staffFor(clientId, outletId).map((s) => ({ personId: s[0], placementId: `pa-${s[0]}`, name: s[1], role: s[2], outletId: s[3] }));
}

/** The client picker for the New pay period sheet (same shape as org-records' loadPlacementChoices). */
export async function mockPayrollClientChoices(): Promise<PlacementChoice[]> {
  await sleep(100);
  return MOCK_CLIENTS.filter(clientVisible).map((c) => ({ id: c.id, name: c.name, outlets: MOCK_OUTLETS.filter((o) => o.clientId === c.id).map((o) => ({ id: o.id, name: o.name })) }));
}

export async function mockSavePayroll(input: PayrollSaveInput, feePercent: number | null = null): Promise<PayrollPeriod> {
  await sleep(300);
  const c = clientOf(input.clientId);
  if (!c || !clientVisible(c)) throw new ExplainedError("not_found");
  const o = input.outletId ? outletOf(input.outletId) : null;
  if ((input.outletId && o?.clientId !== input.clientId) || input.lines.some((l) => outletOf(staffOf(l.personId)?.[3] ?? null)?.clientId !== input.clientId)) throw new ExplainedError("invalid_request");
  if (input.send && input.lines.length === 0 && input.fee === 0) throw new ExplainedError("invalid_request");
  const now = new Date().toISOString();
  const by = me();
  const fields = {
    clientId: c.id, clientName: c.name, outletId: o?.id ?? null, outletName: o?.name ?? null, label: input.label,
    periodStart: input.start, periodEnd: input.end, dueDate: input.due, fee: input.fee, feePercent, note: input.note,
    lines: input.lines.map((l) => lineFor(l.personId, l.days, l.amount)),
  };
  if (input.id) {
    const p = find(input.id);
    if (input.expectedRevision !== null && input.expectedRevision !== p.revision) throw new ExplainedError("stale");
    if (p.status === "paid" || p.status === "cancelled") throw new ExplainedError("invalid_transition");
    Object.assign(p, fields);
    p.history.push(ev("edited", now, by));
    if (input.send && p.status === "draft") {
      p.status = "due";
      p.sentAt = now;
      p.history.push(ev("sent", now, by));
    }
    p.revision += 1;
    return view(p);
  }
  const n = store().length + 1;
  const p: Stored = {
    id: `pp-new-${++seq}`, reference: `BLV-PAY-PLACEHOLDER-${String(n).padStart(3, "0")}`, ...fields,
    status: input.send ? "due" : "draft", revision: 1, sentAt: input.send ? now : null, reportedAt: null, paidAt: null, lastReminderAt: null, cancelledAt: null, cancelReason: null,
    history: [ev("created", now, by), ...(input.send ? [ev("sent", now, by)] : [])],
  };
  store().push(p);
  return view(p);
}

export async function mockSetPayrollStatus(current: { id: string; revision: number }, status: "due" | "paid"): Promise<PayrollPeriod> {
  await sleep(250);
  const p = find(current.id);
  if (current.revision !== p.revision) throw new ExplainedError("stale");
  const now = new Date().toISOString();
  if (status === "due") {
    if (p.status === "draft") {
      if (p.lines.length === 0 && p.fee === 0) throw new ExplainedError("invalid_request");
      p.sentAt = now;
      p.history.push(ev("sent", now, me()));
    } else if (p.status === "reported") {
      // A PAID period is final (lead 2026-12-13, fraud protection): it can never go back to due.
      p.reportedAt = null;
      p.paidAt = null;
      p.history.push(ev("reopened", now, me()));
    } else throw new ExplainedError("invalid_transition");
    p.status = "due";
  } else {
    if (p.status !== "due" && p.status !== "reported") throw new ExplainedError("invalid_transition");
    p.status = "paid";
    p.paidAt = now;
    p.history.push(ev("paid", now, me()));
  }
  p.revision += 1;
  return view(p);
}

export async function mockRemindPayroll(id: string): Promise<PayrollPeriod> {
  await sleep(250);
  const p = find(id);
  if (p.status !== "due" && p.status !== "reported") throw new ExplainedError("invalid_transition");
  if (p.lastReminderAt && Date.now() - Date.parse(p.lastReminderAt) < 3_600_000) throw new ExplainedError("reminder_cooldown");
  const now = new Date().toISOString();
  p.lastReminderAt = now;
  p.history.push(ev("reminder", now, me()));
  p.revision += 1;
  return view(p);
}

export async function mockPersonPayroll(personId: string): Promise<PersonPayrollRow[]> {
  await sleep(200);
  return store()
    .filter(visible)
    .map(view)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate))
    .flatMap((p) =>
      p.lines
        .filter((l) => l.personId === personId)
        .map((l) => ({ periodId: p.id, label: p.label, clientName: p.clientName, dueDate: p.dueDate, days: l.days, amount: l.amount, status: p.status, shownStatus: p.shownStatus })),
    );
}

const canEditAccount = () => getAdminIdentity() === "ops";

export async function mockPayrollSettings(): Promise<PayrollSettings> {
  await sleep(150);
  return { ...account, canEdit: canEditAccount() };
}

export async function mockSavePayrollSettings(input: PayrollSettingsInput): Promise<PayrollSettings> {
  await sleep(300);
  if (!canEditAccount()) throw new ExplainedError("no_access");
  const bank = input.bankName.trim(), name = input.accountName.trim(), note = (input.note ?? "").trim();
  if (bank.length < 2 || bank.length > 80 || name.length < 2 || name.length > 120 || !/^[0-9]{10}$/.test(input.accountNumber) || note.length > 300) throw new ExplainedError("invalid_request");
  account = { bankName: bank, accountName: name, accountNumber: input.accountNumber, note: note || null, updatedAt: new Date().toISOString(), updatedBy: me() };
  return { ...account, canEdit: true };
}

/** Draft: deleted outright. Due / reported: cancelled with a 3-300 character reason. Paid / cancelled: refused. */
export async function mockRemovePayroll(current: { id: string; revision: number }, reason: string | null): Promise<PayrollRemoveResult> {
  await sleep(300);
  const p = find(current.id);
  if (current.revision !== p.revision) throw new ExplainedError("stale");
  if (p.status === "draft") {
    periods = store().filter((x) => x.id !== p.id);
    return { deleted: true };
  }
  if (p.status !== "due" && p.status !== "reported") throw new ExplainedError("invalid_transition");
  const why = (reason ?? "").trim();
  if (why.length < 3 || why.length > 300) throw new ExplainedError("invalid_request");
  const now = new Date().toISOString();
  Object.assign(p, { status: "cancelled", cancelledAt: now, cancelReason: why, revision: p.revision + 1 });
  p.history.push(ev("cancelled", now, me(), why));
  return { deleted: false, item: view(p) };
}

/**
 * SAMPLE bank accounts for the payroll detail page: a fictional bank, the sample staff name and four digits made up
 * from the person's id (never a real account). Fictional numbers only.
 */
export async function mockPayrollBankDetails(personIds: string[]): Promise<PayrollBankDetail[]> {
  await sleep(150);
  return personIds.map((id) => {
    let h = 7;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 10_000;
    const s = STAFF.find((x) => x[0] === id);
    return { personId: id, bankName: "Sample Bank (fictional)", accountName: s?.[1] ?? "Staff member (sample)", accountNumber: `012345${String(h).padStart(4, "0")}` };
  });
}
