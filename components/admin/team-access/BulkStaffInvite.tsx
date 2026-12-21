"use client";

/**
 * Invite many staff at once (lead 2026-12-14). Paste rows or upload a CSV, check the preview, then send.
 * Each row goes through exactly the same two guarded writes as a single invite (staff record, then a reviewed
 * invitation) and is then sent. Rows run one at a time, so a failure never affects the others and can be retried.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "@/components/applicant/icons";
import { createStaff, type StaffFields } from "@/lib/admin/org-records/writes";
import { loadPlacementChoices, type PlacementChoice } from "@/lib/admin/org-records/live";
import { orgErrorMessage } from "@/lib/admin/org-records/transport";
import { inviteUser, sendInvitation } from "@/lib/admin/team-access/hooks";
import { staffInvitationFlow } from "@/lib/admin/team-access/staff-invitation-flow";
import { checkPhone, isValidPhone } from "@/lib/phone/phone";

const MAX_ROWS = 50;
const COLUMNS = ["Full name", "Email", "Phone", "Client", "Outlet", "Job title", "Start date"] as const;
const EXAMPLE = "Full name, Email, Phone, Client, Outlet, Job title, Start date\nAda Okafor, ada@example.com, 08031234567, The Saffron Room, Wuse 2, Waiter, 2026-12-01";

type Outcome = { state: "waiting" | "working" | "sent" | "created" | "failed"; note?: string };
type Row = { line: number; raw: string[]; fields: StaffFields | null; problems: string[]; include: boolean; outcome: Outcome };

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** CSV/TSV line split with quoted cells. */
function splitLine(line: string): string[] {
  const sep = line.includes("\t") ? "\t" : ",";
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted; }
    else if (ch === sep && !quoted) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** 2026-12-01, 01/12/2026 or 1/12/2026 (day first) to YYYY-MM-DD; empty means today. */
function isoDate(v: string): string | null {
  const t = v.trim();
  if (!t) return todayIso();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function parse(text: string, choices: PlacementChoice[]): Row[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length && /name/i.test(lines[0]) && /email/i.test(lines[0])) lines.shift();
  const seen = new Set<string>();
  return lines.slice(0, MAX_ROWS).map((l, i) => {
    const raw = splitLine(l);
    const [name = "", email = "", phone = "", client = "", outlet = "", role = "", start = ""] = raw;
    const problems: string[] = [];
    if (name.trim().length < 2) problems.push("Name missing");
    const mail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) problems.push("Email not valid");
    else if (seen.has(mail)) problems.push("Email repeated in this list");
    seen.add(mail);
    const canon = phone.trim() === "" ? "" : isValidPhone(phone) ? checkPhone(phone).canonical : null;
    if (canon === null) problems.push("Phone not valid");
    const c = choices.find((x) => norm(x.name) === norm(client));
    if (!c) problems.push(client.trim() ? `Unknown client "${client.trim()}"` : "Client missing");
    const o = c ? (outlet.trim() ? c.outlets.find((x) => norm(x.name) === norm(outlet) || norm(x.name).includes(norm(outlet))) : c.outlets.length === 1 ? c.outlets[0] : undefined) : undefined;
    if (c && !o) problems.push(outlet.trim() ? `Unknown outlet "${outlet.trim()}"` : "Outlet missing (client has several)");
    if (!role.trim()) problems.push("Job title missing");
    const date = isoDate(start);
    if (!date) problems.push("Start date not valid");
    else if (date > todayIso()) problems.push("Start date is in the future");
    const fields: StaffFields | null = problems.length ? null : { fullName: name.trim(), email: mail, phone: canon ?? "", department: "", placement: { clientId: c!.id, outletId: o!.id, role: role.trim(), startDate: date! } };
    return { line: i + 1, raw, fields, problems, include: !problems.length, outcome: { state: "waiting" } };
  });
}

export function BulkStaffInvite({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<PlacementChoice[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  useEffect(() => {
    let off = false;
    loadPlacementChoices().then((c) => !off && setChoices(c), (e: unknown) => !off && setLoadError(orgErrorMessage(e, "We could not load your clients. Close this and try again.")));
    return () => { off = true; };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !running && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, running]);

  const chosen = useMemo(() => (rows ?? []).filter((r) => r.include && r.fields && r.outcome.state !== "sent"), [rows]);
  const counts = useMemo(() => {
    const r = rows ?? [];
    return { ok: r.filter((x) => !x.problems.length).length, bad: r.filter((x) => x.problems.length).length, sent: r.filter((x) => x.outcome.state === "sent").length, failed: r.filter((x) => x.outcome.state === "failed" || x.outcome.state === "created").length };
  }, [rows]);

  const setOutcome = (line: number, outcome: Outcome) => setRows((rs) => rs && rs.map((r) => (r.line === line ? { ...r, outcome } : r)));

  async function sendAll() {
    if (!rows || running) return;
    setRunning(true); stop.current = false;
    for (const r of chosen) {
      if (stop.current) break;
      setOutcome(r.line, { state: "working" });
      const flow = staffInvitationFlow({ create: createStaff, invite: inviteUser });
      try {
        const inv = await flow.run(r.fields!);
        try {
          await sendInvitation(inv.id, inv.revision);
          setOutcome(r.line, { state: "sent" });
        } catch {
          setOutcome(r.line, { state: "created", note: "Record and invitation saved, not sent. Send it from Invitations." });
        }
      } catch (e) {
        const saved = flow.saved();
        setOutcome(r.line, { state: "failed", note: saved ? "Staff record saved; the invitation failed. Finish it from Invitations." : orgErrorMessage(e, "Could not save this person.") });
      }
      // Gentle pace: one person at a time, a short pause between, so the email sender is never flooded.
      await new Promise((res) => setTimeout(res, 1200));
    }
    setRunning(false);
  }

  function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 200_000) { setLoadError("That file is too big. Use a CSV with up to 50 people."); return; }
    void f.text().then((t) => { setText(t); setRows(null); });
  }

  const chip = (o: Outcome, problems: string[]) =>
    problems.length ? <span className="text-[12.5px] font-semibold text-(--ap-rose)">{problems.join(" · ")}</span>
    : o.state === "sent" ? <span className="text-[12.5px] font-bold text-[#17803d]">Sent</span>
    : o.state === "working" ? <span className="text-[12.5px] font-semibold text-(--ap-muted)">Sending...</span>
    : o.state === "created" || o.state === "failed" ? <span className="text-[12.5px] font-semibold text-[#b45309]">{o.note}</span>
    : <span className="text-[12.5px] font-semibold text-(--ap-muted)">Ready</span>;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="bulk-title">
      <button type="button" aria-label="Close" onClick={() => !running && onClose()} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-y-0 right-0 flex w-[min(880px,100vw)] flex-col bg-(--ap-surface) text-(--ap-ink) shadow-2xl">
        <div className="flex items-center justify-between border-b border-(--ap-line) px-5 py-3">
          <h2 id="bulk-title" className="m-0 text-[18px] font-extrabold">Invite many staff</h2>
          <button type="button" disabled={running} onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-(--ap-line-2)" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loadError ? <p role="alert" className="mb-3 text-[14px] text-(--ap-rose)">{loadError}</p> : null}
          {!rows ? (
            <>
              <p className="text-[14px] text-(--ap-ink-2)">
                One person per line, up to {MAX_ROWS}: <b>{COLUMNS.join(", ")}</b>. Paste from a spreadsheet or upload a CSV. Start date is optional (today if empty). Each person gets their own record and invitation, the same as inviting one by one.
              </p>
              <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} rows={12} aria-label="People to invite" className="ap-input mt-3 w-full font-mono text-[13px] max-[767px]:h-[200px] max-[767px]:rounded-[18px] max-[767px]:font-sans max-[767px]:text-[15px] max-[767px]:leading-snug" />
              <label className="ap-btn ap-btn-s mt-3 inline-flex cursor-pointer max-[767px]:h-12 max-[767px]:w-full max-[767px]:justify-center">
                Upload CSV
                <input type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
              </label>
            </>
          ) : (
            <>
              <p className="text-[14px] text-(--ap-ink-2)">
                <b>{counts.ok}</b> ready{counts.bad ? <>, <b className="text-(--ap-rose)">{counts.bad}</b> need fixing (they are skipped)</> : null}
                {counts.sent ? <>, <b className="text-[#17803d]">{counts.sent}</b> sent</> : null}
                {counts.failed ? <>, <b className="text-[#b45309]">{counts.failed}</b> need a look</> : null}.
              </p>
              <ul className="m-0 mt-3 flex list-none flex-col p-0">
                {rows.map((r) => (
                  <li key={r.line} className="flex items-start gap-3 border-b border-(--ap-line-2) py-2.5 text-[14px]">
                    <input type="checkbox" className="mt-1" disabled={!!r.problems.length || running || r.outcome.state === "sent"} checked={r.include && !r.problems.length} aria-label={`Include ${r.raw[0] || `line ${r.line}`}`}
                      onChange={(e) => setRows((rs) => rs && rs.map((x) => (x.line === r.line ? { ...x, include: e.target.checked } : x)))} />
                    <span className="min-w-0 flex-1">
                      <b className="block break-words">{r.raw[0] || `Line ${r.line}`}</b>
                      <span className="block text-[13px] break-words text-(--ap-muted)">{[r.raw[1], r.raw[3], r.raw[4], r.raw[5]].filter(Boolean).join(" · ")}</span>
                      {chip(r.outcome, r.problems)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-(--ap-line) px-5 py-3 max-[767px]:mx-0! max-[767px]:flex-col-reverse max-[767px]:flex-nowrap max-[767px]:items-stretch max-[767px]:gap-2.5 max-[767px]:px-4 max-[767px]:[&>button]:h-12 max-[767px]:[&>button]:w-full">
          {!rows ? (
            <>
              <button type="button" onClick={onClose} className="ap-btn ap-btn-s">Cancel</button>
              <button type="button" disabled={!choices || !text.trim()} onClick={() => choices && setRows(parse(text, choices))} className="ap-btn ap-btn-p">
                {choices ? "Check the list" : "Loading clients..."}
              </button>
            </>
          ) : running ? (
            <button type="button" onClick={() => { stop.current = true; }} className="ap-btn ap-btn-s">Stop after this person</button>
          ) : (
            <>
              <button type="button" onClick={() => setRows(null)} className="ap-btn ap-btn-s">Edit the list</button>
              <button type="button" disabled={!chosen.length} onClick={() => void sendAll()} className="ap-btn ap-btn-p">
                {counts.sent ? `Send the remaining ${chosen.length}` : `Create and send ${chosen.length} invitation${chosen.length === 1 ? "" : "s"}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
