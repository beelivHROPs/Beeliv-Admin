/**
 * Payroll exports (lead 2026-12-13): CSV (Excel / Google Sheets) and PDF, for one pay period (staff breakdown) or
 * for the list of pay periods on screen. Built in the browser from the data already on the page, so an export never
 * holds more than the signed-in Admin can already see.
 *
 * Structure, the same in both formats:
 *   1. Title and details block (who, which client / outlet, which dates, status, when exported).
 *   2. The table, numbered rows, fixed columns.
 *   3. Totals.
 * CSV: account numbers are written as text (="0123456789") so spreadsheets keep the leading zero; a BOM makes Excel
 * read names and the naira sign correctly. PDF: a clean print page opens and the browser's "Save as PDF" makes the file
 * (no PDF library added to the app).
 */
import type { PayrollBankDetail, PayrollPeriod } from "./types";
import { bucketOf, feeLabel, formatNaira } from "./types";

/* ---------------- shared ---------------- */

/** Daily rate shown in the sheet: pay / days, only when days are recorded. */
export const dayRate = (amount: number, days: number | null): number | null => (days && days > 0 ? Math.round((amount / days) * 100) / 100 : null);

const STATUS_TEXT: Record<string, string> = { draft: "Draft", due: "Sent to client", overdue: "Overdue", reported: "Client says paid", paid: "Paid", cancelled: "Cancelled" };
const statusOf = (p: PayrollPeriod) => STATUS_TEXT[bucketOf(p)] ?? p.status;
const longDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const stamp = () => new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });
const safeName = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");

/* ---------------- CSV ---------------- */

const cell = (v: string | number | null | undefined): string => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const asText = (v: string) => `"=""${v.replace(/"/g, "")}"""`;
const line = (cells: (string | number | null | undefined)[]) => cells.map(cell).join(",");

export function periodCsv(p: PayrollPeriod, banks: Map<string, PayrollBankDetail> | null): string {
  const out: string[] = [];
  out.push(line(["Beeliv Hospitality - Pay breakdown"]));
  out.push(line(["Pay period", p.label]));
  out.push(line(["Reference", p.reference]));
  out.push(line(["Client", p.clientName]));
  out.push(line(["Outlet", p.outletName ?? "All outlets"]));
  out.push(line(["Dates", `${longDate(p.periodStart)} to ${longDate(p.periodEnd)}`]));
  out.push(line(["Due", longDate(p.dueDate)]));
  out.push(line(["Status", statusOf(p)]));
  out.push(line(["Exported", stamp()]));
  out.push("");
  out.push(line(["#", "Staff", "Role", "Days", "Salary (NGN)", "Allowances (NGN)", "Allowance reasons", "Deductions (NGN)", "Deduction reasons", "Pay (NGN)", "Bank", "Account name", "Account number"]));
  p.lines.forEach((l, i) => {
    const b = banks?.get(l.personId);
    out.push([cell(i + 1), cell(l.name), cell(l.role), cell(l.days), cell(l.salary), cell(Math.round((l.amount - l.salary) * 100) / 100), cell(l.allowances.map((a) => `${a.reason} ${a.amount}`).join("; ")), cell(Math.round((l.amount - l.net) * 100) / 100), cell(l.deductions.map((d) => `${d.reason} ${d.amount}`).join("; ")), cell(l.net), cell(b?.bankName ?? ""), cell(b?.accountName ?? ""), b ? asText(b.accountNumber) : ""].join(","));
  });
  out.push("");
  out.push(line(["", "Staff pay (NGN)", "", "", "", p.staffPay]));
  out.push(line(["", `${feeLabel(p)} (NGN)`, "", "", "", p.fee]));
  out.push(line(["", "Total to pay (NGN)", "", "", "", p.total]));
  out.push(line(["", "Staff on this period", "", "", "", p.lines.length]));
  return out.join("\r\n");
}

export function listCsv(items: PayrollPeriod[], filterText: string): string {
  const out: string[] = [];
  out.push(line(["Beeliv Hospitality - Payroll"]));
  out.push(line(["Showing", filterText]));
  out.push(line(["Exported", stamp()]));
  out.push("");
  out.push(line(["#", "Reference", "Client", "Outlet", "Pay period", "From", "To", "Due", "Status", "Staff", "Staff pay (NGN)", "Beeliv fee (NGN)", "Total (NGN)", "Paid on"]));
  items.forEach((p, i) => out.push(line([i + 1, p.reference, p.clientName, p.outletName ?? "All outlets", p.label, p.periodStart, p.periodEnd, p.dueDate, statusOf(p), p.staffCount || p.lines.length, p.staffPay, p.fee, p.total, p.paidAt ? p.paidAt.slice(0, 10) : ""])));
  out.push("");
  out.push(line(["", "Totals", "", "", "", "", "", "", "", items.reduce((n, p) => n + (p.staffCount || p.lines.length), 0), sum(items.map((p) => p.staffPay)), sum(items.map((p) => p.fee)), sum(items.map((p) => p.total))]));
  return out.join("\r\n");
}

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

function download(name: string, csv: string): void {
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadPeriodCsv = (p: PayrollPeriod, banks: Map<string, PayrollBankDetail> | null) => download(`payroll-${safeName(p.reference || p.id)}.csv`, periodCsv(p, banks));
export const downloadListCsv = (items: PayrollPeriod[], filterText: string) => download(`payroll-${new Date().toISOString().slice(0, 10)}.csv`, listCsv(items, filterText));

/* ---------------- PDF (print page) ---------------- */

const esc = (s: string | number | null | undefined) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const PRINT_CSS = `
  @page { size: A4 landscape; margin: 14mm 12mm 16mm; }
  * { box-sizing: border-box; }
  body { font: 11px/1.45 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1d1418; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #6b1f3f; padding-bottom: 8px; margin-bottom: 12px; }
  header .who { display: flex; align-items: center; gap: 12px; }
  header .logo { height: 54px; width: auto; display: block; }
  header .brand { font: 700 18px/1.1 Georgia, serif; color: #2a0b47; }
  header .doc { font-size: 15px; font-weight: 700; margin-top: 2px; }
  header .meta { text-align: right; color: #6f6469; font-size: 10px; }
  dl.facts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px 18px; margin: 0 0 14px; padding: 10px 12px; background: #faf6f8; border: 1px solid #eadfe4; border-radius: 6px; }
  dl.facts div { min-width: 0; } dl.facts dt { color: #6f6469; font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; } dl.facts dd { margin: 1px 0 0; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { background: #f2ecef; color: #4a3f44; font-size: 9.5px; text-transform: uppercase; letter-spacing: .04em; text-align: left; }
  th, td { border: 1px solid #e3d9de; padding: 5px 7px; vertical-align: top; }
  tr { page-break-inside: avoid; }
  tbody tr:nth-child(even) td { background: #fcfafb; }
  td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.i { color: #9a8f94; text-align: center; width: 28px; }
  td.mono { font-family: Consolas, "Courier New", monospace; letter-spacing: .04em; }
  table.totals { width: 320px; margin: 12px 0 0 auto; }
  table.totals td { border: none; border-bottom: 1px solid #eadfe4; padding: 5px 4px; }
  table.totals tr.grand td { border-top: 2px solid #6b1f3f; border-bottom: none; font-weight: 800; font-size: 13px; }
  @media screen { body { padding: 18px 22px; } }
  footer { margin-top: 16px; color: #8d8287; font-size: 9.5px; display: flex; justify-content: space-between; }
`;

function openPrint(title: string, body: string): void {
  const w = window.open("", "_blank", "width=1100,height=800");
  if (!w) {
    alert("Your browser blocked the PDF window. Allow pop-ups for this site, then try again.");
    return;
  }
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${body}<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},150)});<\/script></body></html>`);
  w.document.close();
}

const head = (doc: string, sub: string) =>
  `<header><div class="who"><img class="logo" src="${esc(window.location.origin)}/images/beeliv-logo-full-colour.png" alt="Beeliv Hospitality" /><div><div class="brand">Beeliv Hospitality</div><div class="doc">${esc(doc)}</div></div></div><div class="meta">${esc(sub)}<br/>Exported ${esc(stamp())}</div></header>`;
const facts = (rows: [string, string][]) => `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
const foot = (left: string, bank: boolean) => `<footer><span>${esc(left)}</span><span>${bank ? "Confidential: contains staff bank details" : "Confidential"}</span></footer>`;

export function printPeriodPdf(p: PayrollPeriod, banks: Map<string, PayrollBankDetail> | null): void {
  const rows = p.lines
    .map((l, i) => {
      const b = banks?.get(l.personId);
      const allow = l.amount - l.salary, ded = l.amount - l.net;
      return `<tr><td class="i">${i + 1}</td><td><b>${esc(l.name)}</b></td><td>${esc(l.role || "–")}</td><td class="n">${esc(l.days ?? "–")}</td><td class="n">${esc(formatNaira(l.salary))}</td><td class="n">${allow > 0 ? `+${esc(formatNaira(allow))}` : "–"}</td><td class="n">${ded > 0 ? `−${esc(formatNaira(ded))}` : "–"}</td><td class="n"><b>${esc(formatNaira(l.net))}</b></td><td>${esc(b?.bankName ?? "–")}</td><td>${esc(b?.accountName ?? "–")}</td><td class="mono">${esc(b?.accountNumber ?? "–")}</td></tr>`;
    })
    .join("");
  const body =
    head("Pay breakdown", p.reference) +
    facts([
      ["Client", p.clientName],
      ["Outlet", p.outletName ?? "All outlets"],
      ["Pay period", p.label],
      ["Status", statusOf(p)],
      ["From", longDate(p.periodStart)],
      ["To", longDate(p.periodEnd)],
      ["Due", longDate(p.dueDate)],
      ["Staff", String(p.lines.length)],
    ]) +
    `<table><thead><tr><th>#</th><th>Staff</th><th>Role</th><th class="n">Days</th><th class="n">Salary</th><th class="n">Allowances</th><th class="n">Deductions</th><th class="n">Pay</th><th>Bank</th><th>Account name</th><th>Account number</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<table class="totals"><tr><td>Staff pay</td><td class="n">${esc(formatNaira(p.staffPay))}</td></tr><tr><td>${esc(feeLabel(p))}</td><td class="n">${esc(formatNaira(p.fee))}</td></tr><tr class="grand"><td>Total to pay</td><td class="n">${esc(formatNaira(p.total))}</td></tr></table>` +
    foot(`${p.clientName} · ${p.label}`, !!banks);
  openPrint(`Payroll ${p.reference}`, body);
}

export function printListPdf(items: PayrollPeriod[], filterText: string): void {
  const rows = items
    .map(
      (p, i) =>
        `<tr><td class="i">${i + 1}</td><td>${esc(p.reference)}</td><td><b>${esc(p.clientName)}</b><br/><span style="color:#8d8287">${esc(p.outletName ?? "All outlets")}</span></td><td>${esc(p.label)}</td><td>${esc(longDate(p.dueDate))}</td><td>${esc(statusOf(p))}</td><td class="n">${esc(p.staffCount || p.lines.length)}</td><td class="n">${esc(formatNaira(p.staffPay))}</td><td class="n">${esc(formatNaira(p.fee))}</td><td class="n"><b>${esc(formatNaira(p.total))}</b></td></tr>`,
    )
    .join("");
  const body =
    head("Payroll", filterText) +
    facts([
      ["Pay periods", String(items.length)],
      ["Staff pay", formatNaira(sum(items.map((p) => p.staffPay)))],
      ["Beeliv fees", formatNaira(sum(items.map((p) => p.fee)))],
      ["Total", formatNaira(sum(items.map((p) => p.total)))],
    ]) +
    `<table><thead><tr><th>#</th><th>Reference</th><th>Client / outlet</th><th>Pay period</th><th>Due</th><th>Status</th><th class="n">Staff</th><th class="n">Staff pay</th><th class="n">Fee</th><th class="n">Total</th></tr></thead><tbody>${rows}</tbody></table>` +
    foot(filterText, false);
  openPrint("Payroll", body);
}
