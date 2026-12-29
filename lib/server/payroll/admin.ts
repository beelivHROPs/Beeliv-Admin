import "server-only";
import { adminClient, sessionClient } from "../auth/session";
import { AuthFailure } from "../auth/service";
import { limitAuth } from "../auth/rate";
import { projectPeriod, projectPeriods, projectPersonRows, projectSettings, projectStaffOptions } from "../../admin/payroll/types";
import { projectFees, projectPrefill, projectStaffPay } from "../../admin/payroll/ledger-types";

/**
 * Admin Payroll (docs/contracts/payroll.sql, payroll-account-cancel.sql): list, staff pre-fill, save, status, reminder,
 * one person's pay, the payment account (read / Head of Operations save) and delete-draft / cancel-sent.
 * Admin session with AAL2 (same proof as Support). The database re-checks the permission (payroll.read / remind /
 * manage), the HR officer's client scope, the revision and the transition. Inputs are validated strictly here first.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const bad = (): never => { throw new AuthFailure("invalid_request", 400); };

async function actor(write: boolean) {
  const client = await sessionClient("admin");
  const { data: identity, error: identityError } = await client.auth.getUser();
  const { data: proof, error: proofError } = await client.auth.getClaims();
  const user = identity.user, claims = proof?.claims;
  if (identityError || proofError || !user?.email_confirmed_at || claims?.sub !== user.id || typeof claims.session_id !== "string" || !UUID.test(claims.session_id)) throw new AuthFailure("unauthenticated", 401);
  if (claims.aal !== "aal2") throw new AuthFailure("mfa_required", 403);
  await limitAuth("admin", write ? "org_write" : "org_read", `payroll:${user.id}`);
  return { uid: user.id, sessionId: claims.session_id as string };
}

const PLAIN = ["stale", "invalid_transition", "invalid_request", "not_found"];

async function call(fn: string, args: Rec, write: boolean, cooldown = false) {
  const who = await actor(write);
  const { data, error } = await adminClient("admin").rpc(fn, { p_actor_uid: who.uid, p_session_id: who.sessionId, ...args });
  if (error) throw new AuthFailure("unavailable", 503);
  const d = rec(data);
  if (d?.ok === false) {
    const reason = typeof d.reason === "string" ? d.reason : "";
    if (reason === "no_access") throw new AuthFailure("no_access", 403);
    // The reminder's own "one per hour" rule is a plain refusal the sheet explains, not a request flood.
    if (reason === "rate_limited" && cooldown) return { ok: false as const, reason: "reminder_cooldown" };
    if (reason === "rate_limited") throw new AuthFailure("rate_limited", 429);
    return { ok: false as const, reason: PLAIN.includes(reason) ? reason : "unavailable", ...(Number.isSafeInteger(d.revision) ? { revision: d.revision } : {}) };
  }
  if (d?.ok !== true) throw new AuthFailure("unavailable", 503);
  return d;
}

/* ---------- strict input checks ---------- */

function only(input: Rec, keys: string[]) {
  if (Object.keys(input).some((k) => !keys.includes(k))) bad();
}
const uuid = (v: unknown): string => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : bad());
const uuidOrNull = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : uuid(v));
const revision = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) >= 1 && (v as number) <= 1_000_000 ? (v as number) : bad());
function isoDate(v: unknown): string {
  if (typeof v !== "string" || !DATE.test(v)) return bad();
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : bad();
}
const dayNumber = (iso: string) => Math.round(new Date(`${iso}T00:00:00Z`).getTime() / 86_400_000);
/** Naira with at most 2 decimals, 0 <= v < max. Returned in kobo-safe form. */
function money(v: unknown, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v >= max) return bad();
  const kobo = Math.round(v * 100);
  if (Math.abs(kobo - v * 100) > 1e-6) return bad();
  return kobo / 100;
}

function parseSave(input: Rec) {
  only(input, ["id", "expectedRevision", "clientId", "outletId", "label", "start", "end", "due", "fee", "note", "lines", "send"]);
  const id = uuidOrNull(input.id);
  const expectedRevision = id ? revision(input.expectedRevision) : input.expectedRevision === null || input.expectedRevision === undefined ? null : bad();
  const clientId = uuid(input.clientId);
  const outletId = uuidOrNull(input.outletId);
  const label = typeof input.label === "string" ? input.label.trim() : bad();
  if (label.length < 2 || label.length > 60) bad();
  const start = isoDate(input.start), end = isoDate(input.end), due = isoDate(input.due);
  if (dayNumber(end) < dayNumber(start) || dayNumber(end) - dayNumber(start) > 62) bad();
  const fee = money(input.fee, 1_000_000_000);
  const noteRaw = input.note === null || input.note === undefined ? "" : typeof input.note === "string" ? input.note.trim() : bad();
  if (noteRaw.length > 500) bad();
  if (!Array.isArray(input.lines) || input.lines.length > 300) bad();
  const seen = new Set<string>();
  const lines = (input.lines as unknown[]).map((raw) => {
    const l = rec(raw) ?? bad();
    only(l, ["personId", "days", "amount", "deductions"]);
    const personId = uuid(l.personId);
    if (seen.has(personId)) bad();
    seen.add(personId);
    const days = l.days === null || l.days === undefined ? null : Number.isSafeInteger(l.days) && (l.days as number) >= 0 && (l.days as number) <= 62 ? (l.days as number) : bad();
    // Sent as a fixed 2-decimal string: matches the database's amount pattern exactly.
    const amount = money(l.amount, 100_000_000).toFixed(2);
    // Deductions: up to 10 {reason, amount}; never more than the pay (the database re-checks).
    const rawDeds = l.deductions === undefined || l.deductions === null ? [] : Array.isArray(l.deductions) && l.deductions.length <= 10 ? l.deductions : bad();
    const deductions = rawDeds.map((x) => {
      const d = rec(x) ?? bad();
      only(d, ["reason", "amount"]);
      const reason = typeof d.reason === "string" ? d.reason.trim() : "";
      if (reason.length < 2 || reason.length > 80) bad();
      const value = money(d.amount, 100_000_000);
      if (!(value > 0)) bad();
      return { reason, amount: value.toFixed(2) };
    });
    if (deductions.reduce((n, d) => n + Number(d.amount), 0) > Number(amount) + 0.001) bad();
    return days === null ? { personId, amount, deductions } : { personId, days, amount, deductions };
  });
  if (typeof input.send !== "boolean") bad();
  return { id, expectedRevision, clientId, outletId, label, start, end, due, fee, note: noteRaw || null, lines, send: input.send as boolean };
}

/** Trimmed text of min..max characters, or a 400. */
function text(v: unknown, min: number, max: number): string {
  const t = typeof v === "string" ? v.trim() : bad();
  return t.length >= min && t.length <= max ? t : bad();
}
const ACCOUNT_NUMBER = /^[0-9]{10}$/;
/** Whole kobo, 1 .. ₦1,000,000,000. */
const koboAmount = (v: unknown): number => (Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 100_000_000_000 ? (v as number) : bad());
/** A fee percent 0..100 with at most 2 decimals. */
function percent(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) return bad();
  return Math.abs(Math.round(v * 100) - v * 100) < 1e-6 ? Math.round(v * 100) / 100 : bad();
}

function settingsReply(d: Rec) {
  return { ok: true, ...projectSettings(d) };
}

export async function payrollAdmin(action: string, input: Rec) {
  switch (action) {
    case "list": {
      only(input, []);
      const d = await call("payroll_admin_list", {}, false);
      if (d.ok !== true) return d;
      return { ok: true, canManage: d.canManage === true, canRemind: d.canRemind === true, items: projectPeriods(d.items) };
    }
    case "staff": {
      only(input, ["clientId", "outletId"]);
      const d = await call("payroll_admin_staff", { p_client: uuid(input.clientId), p_outlet: uuidOrNull(input.outletId) }, false);
      if (d.ok !== true) return d;
      return { ok: true, items: projectStaffOptions(d.items) };
    }
    case "save": {
      const s = parseSave(input);
      const d = await call("payroll_admin_save", {
        p_id: s.id, p_expected_revision: s.expectedRevision, p_client: s.clientId, p_outlet: s.outletId, p_label: s.label,
        p_start: s.start, p_end: s.end, p_due: s.due, p_fee: s.fee, p_note: s.note, p_lines: s.lines, p_send: s.send,
      }, true);
      if (d.ok !== true) return d;
      const item = projectPeriod(d.item);
      if (!item) throw new AuthFailure("unavailable", 503);
      return { ok: true, item };
    }
    case "status": {
      only(input, ["id", "expectedRevision", "status"]);
      const status = input.status === "due" || input.status === "paid" ? input.status : bad();
      const d = await call("payroll_admin_set_status", { p_id: uuid(input.id), p_expected_revision: revision(input.expectedRevision), p_status: status }, true);
      if (d.ok !== true) return d;
      const item = projectPeriod(d.item);
      if (!item) throw new AuthFailure("unavailable", 503);
      return { ok: true, item };
    }
    case "remind": {
      only(input, ["id"]);
      const d = await call("payroll_admin_remind", { p_id: uuid(input.id) }, true, true);
      if (d.ok !== true) return d;
      const item = projectPeriod(d.item);
      if (!item) throw new AuthFailure("unavailable", 503);
      return { ok: true, item };
    }
    case "person": {
      only(input, ["personId"]);
      const d = await call("payroll_admin_person", { p_person: uuid(input.personId) }, false);
      if (d.ok !== true) return d;
      return { ok: true, items: projectPersonRows(d.items) };
    }
    case "settings": {
      only(input, []);
      const d = await call("payroll_admin_settings", {}, false);
      if (d.ok !== true) return d;
      return settingsReply(d);
    }
    case "settings-save": {
      only(input, ["bankName", "accountName", "accountNumber", "note"]);
      const accountNumber = typeof input.accountNumber === "string" && ACCOUNT_NUMBER.test(input.accountNumber) ? input.accountNumber : bad();
      const note = input.note === null || input.note === undefined ? "" : typeof input.note === "string" ? input.note.trim() : bad();
      if (note.length > 300) bad();
      const d = await call("payroll_admin_settings_set", { p_bank: text(input.bankName, 2, 80), p_account_name: text(input.accountName, 2, 120), p_account_number: accountNumber, p_note: note || null }, true);
      if (d.ok !== true) return d;
      return settingsReply(d);
    }
    case "remove": {
      only(input, ["id", "expectedRevision", "reason"]);
      // The reason is required by the database only for a sent period; when given it must be 3-300 characters.
      const reason = input.reason === null || input.reason === undefined || input.reason === "" ? null : text(input.reason, 3, 300);
      const d = await call("payroll_admin_remove", { p_id: uuid(input.id), p_expected_revision: revision(input.expectedRevision), p_reason: reason }, true);
      if (d.ok !== true) return d;
      if (d.deleted === true) return { ok: true, deleted: true };
      const item = projectPeriod(d.item);
      if (!item) throw new AuthFailure("unavailable", 503);
      return { ok: true, deleted: false, item };
    }
    /* ---------- ledger (payroll_ledger_2): salary, allowances / deductions, fees, pre-fill, save with entries ---------- */
    case "ledger": {
      only(input, ["personId"]);
      const d = await call("payroll_ledger_person", { p_person: uuid(input.personId) }, false);
      return d.ok === true ? { ok: true, ...projectStaffPay(d) } : d;
    }
    case "ledger-salary": {
      only(input, ["personId", "monthlyKobo", "from", "note"]);
      const note = input.note === null || input.note === undefined || input.note === "" ? null : text(input.note, 1, 120);
      const d = await call("payroll_ledger_salary_set", { p_person: uuid(input.personId), p_monthly_kobo: koboAmount(input.monthlyKobo), p_from: isoDate(input.from), p_note: note }, true);
      return d.ok === true ? { ok: true, ...projectStaffPay(d) } : d;
    }
    case "ledger-add": {
      only(input, ["personId", "kind", "amountKobo", "reason", "date"]);
      const kind = input.kind === "allowance" || input.kind === "deduction" ? input.kind : bad();
      const d = await call("payroll_ledger_add", { p_person: uuid(input.personId), p_kind: kind, p_amount_kobo: koboAmount(input.amountKobo), p_reason: text(input.reason, 2, 80), p_date: isoDate(input.date) }, true);
      return d.ok === true ? { ok: true, ...projectStaffPay(d) } : d;
    }
    case "ledger-reverse": {
      only(input, ["id", "reason"]);
      const d = await call("payroll_ledger_reverse", { p_id: uuid(input.id), p_reason: text(input.reason, 2, 120) }, true);
      return d.ok === true ? { ok: true, ...projectStaffPay(d) } : d;
    }
    case "fees": {
      only(input, []);
      const d = await call("payroll_fee_settings", {}, false);
      return d.ok === true ? { ok: true, ...projectFees(d) } : d;
    }
    case "fee-default": {
      only(input, ["percent"]);
      const d = await call("payroll_fee_default_set", { p_percent: percent(input.percent) }, true);
      return d.ok === true ? { ok: true, ...projectFees(d) } : d;
    }
    case "fee-client": {
      only(input, ["clientId", "percent"]);
      const p = input.percent === null ? null : percent(input.percent);
      const d = await call("payroll_fee_client_set", { p_client: uuid(input.clientId), p_percent: p }, true);
      return d.ok === true ? { ok: true, ...projectFees(d) } : d;
    }
    case "prefill": {
      only(input, ["clientId", "outletId", "end", "periodId"]);
      const end = input.end === null || input.end === undefined ? null : isoDate(input.end);
      const d = await call("payroll_admin_prefill", { p_client: uuid(input.clientId), p_outlet: uuidOrNull(input.outletId), p_end: end, p_period: uuidOrNull(input.periodId) }, false);
      return d.ok === true ? { ok: true, ...projectPrefill(d) } : d;
    }
    case "save-ledger": {
      const { feePercent: rawPercent, adjustments: rawAdj, ...rest } = input;
      const s = parseSave(rest);
      const feePercent = rawPercent === null || rawPercent === undefined ? null : percent(rawPercent);
      if (!Array.isArray(rawAdj) || rawAdj.length > 500) bad();
      const adjustments = [...new Set((rawAdj as unknown[]).map(uuid))];
      const d = await call("payroll_admin_save_ledger", {
        p_id: s.id, p_expected_revision: s.expectedRevision, p_client: s.clientId, p_outlet: s.outletId, p_label: s.label,
        p_start: s.start, p_end: s.end, p_due: s.due, p_fee: s.fee, p_note: s.note, p_lines: s.lines, p_send: s.send,
        p_fee_percent: feePercent, p_adjustments: adjustments,
      }, true);
      if (d.ok !== true) return d;
      const item = projectPeriod(d.item);
      if (!item) throw new AuthFailure("unavailable", 503);
      return { ok: true, item };
    }
    default: throw new AuthFailure("invalid_request", 404);
  }
}
