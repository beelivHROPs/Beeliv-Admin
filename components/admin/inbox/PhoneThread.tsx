"use client";

/**
 * Stage 3 phone conversation, translated from the design sheet (project/PA_Thread.dc.html): back / type / "…" top bar,
 * header card, bubbles on #faf9f7, reply bar with round send button, "Mark as resolved" under it.
 * Desktop parity (InboxScreen Chat + Details):
 *   reply / internal note ...... "…" sheet → Write an internal note (lead 2026-12-20: no toggle on the bar); note mode tints the bar amber, Cancel returns
 *   reply & resolve ............ "Mark as resolved" becomes "Send and resolve" once something is typed
 *   status / escalate (reason) . "…" sheet → Status; escalating asks for the reason in the same sheet
 *   assign ..................... "…" sheet → Assigned to
 *   details .................... "…" sheet → Details (same rows as desktop)
 *   request progress ........... "…" sheet → Request progress (staff requests, live)
 *   enquiry / request form ..... first message drawn as the sheet's card with labelled rows (tap to call / email)
 *   day breaks, system lines, notes, 20 s refresh, read-only for viewers ... kept
 */
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import { PhoneBell } from "@/components/admin/phone/Frame";
import "@/components/admin/phone/pa.css";
import { toast } from "@/components/ui/toast";
import { assignCase, caseSource, createJobHref, inboxIsLive, noteCase, replyCase, statusCase, type CaseFull, type CaseMessage, type CaseSource, type CaseStatus } from "@/lib/admin/inbox/cases";
import { updateWorkforceRequest } from "@/lib/admin/inbox/service";
import type { WorkforceRequestStatus } from "@/lib/admin/inbox/types";
import { errorMessage } from "@/lib/shared/error-messages";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { clock, day, dayLabel, full, InboxScreen, REQUEST_STATUS, SOURCE, STATUS, title, useCase, useList, waited } from "./InboxScreen";
import { NEEDS, PROGRESS, sourceDate, splitLocation } from "./SourceCard";

/** /admin/inbox/[id]: the phone conversation on phones, the split view (this case open) otherwise. */
export function InboxCaseEntry({ id }: { id: string }) {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneThread id={id} /> : <InboxScreen caseId={id} />;
}

const ago = (iso: string) => {
  const m = Math.max(1, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} ${Math.floor(m / 60) === 1 ? "hour" : "hours"} ago` : `${Math.floor(m / 1440)} ${Math.floor(m / 1440) === 1 ? "day" : "days"} ago`;
};
/** The sheet writes times in lower case ("9:10 am"). */
const time = (iso: string) => clock(iso).toLowerCase();
const TONE: Record<CaseStatus, string> = { new: "in", open: "mu", waiting: "wn", escalated: "ro", resolved: "ok" };
const svg = (d: ReactNode, size = 18) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;

function Top({ titleText, onMore }: { titleText: string; onMore?: () => void }) {
  return (
    <div className="pa-top">
      <Link href="/admin/inbox" className="pa-rb" aria-label="Back to Inbox">{svg(<path d="M15 6l-6 6 6 6" />, 20)}</Link>
      <div className="pa-tt">{titleText}</div>
      {onMore ? <button type="button" className="pa-rb" aria-label="More actions" onClick={onMore}>{svg(<><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>)}</button> : null}
      <PhoneBell />
    </div>
  );
}

export function PhoneThread({ id }: { id: string }) {
  const one = useCase(id);
  const list = useList("all", "");
  const canManage = list.data?.canManage ?? false;
  const canAssignOthers = list.data?.canAssignOthers ?? false;

  if (one.error || !one.data) {
    return (
      <div className="pa pa-dk-page flex h-full flex-col bg-[#f8f7fa]">
        <Top titleText="Conversation" />
        <div className="pa-body px-4">
          {one.error ? (
            <div className="pa-card">
              <p className="pa-empty">{one.error === "restricted" ? "Your role cannot open this conversation." : one.error === "notfound" ? "Conversation not found. It may belong to a client you no longer cover." : "We could not load this conversation. Check your connection and try again."}</p>
              <div className="flex gap-2 px-3.5 pb-3.5">{one.error === "failed" ? <button type="button" className="pa-gbtn" onClick={one.retry}>Try again</button> : <Link href="/admin/inbox" className="pa-gbtn">Back to Inbox</Link>}</div>
            </div>
          ) : (
            <div role="status" aria-label="Loading conversation" className="flex flex-col gap-3"><div className="ap-shimmer h-20 rounded-[20px]" /><div className="ap-shimmer h-16 w-3/4 rounded-[14px]" /><div className="ap-shimmer h-14 w-2/3 self-end rounded-[14px]" /></div>
          )}
        </div>
      </div>
    );
  }
  return <Thread c={one.data} canManage={canManage} canAssignOthers={canAssignOthers} />;
}

function Thread({ c, canManage, canAssignOthers }: { c: CaseFull; canManage: boolean; canAssignOthers: boolean }) {
  const r = c.row;
  const [mode, setMode] = useState<"reply" | "note">(r.canReply ? "reply" : "note");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<null | "menu" | "status" | "assign" | "details" | "progress" | "escalate">(null);
  const [reason, setReason] = useState("");
  const [progress, setProgress] = useState("");
  const [source, setSource] = useState<CaseSource | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const last = c.messages.at(-1)?.id;
  useEffect(() => {
    let off = false;
    void caseSource(r.id).then((s) => !off && setSource(s));
    return () => { off = true; };
  }, [r.id, r.revision]);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [last]);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.add({ title: done, type: "success" });
      return true;
    } catch (e) {
      toast.add({ title: "That didn't go through", description: errorMessage(e), type: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function send(resolve: boolean) {
    const body = text.trim();
    if (!body || busy) return;
    if (await run(() => (mode === "note" ? noteCase(r, body) : replyCase(r, body, resolve)), mode === "note" ? "Note added" : resolve ? "Sent and resolved" : "Sent")) setText("");
  }
  async function setStatus(next: Exclude<CaseStatus, "new">, why = "") {
    setSheet(null);
    if (next !== r.status) await run(() => statusCase(r, next, why), next === "resolved" ? "Marked as resolved" : "Status updated");
  }
  const close = () => setSheet(null);
  const jobHref = createJobHref(source, r.outletName);
  const max = mode === "note" ? 2000 : 1000;
  const typed = text.trim().length > 0;
  const assigned = r.assignedTo ? `assigned to ${r.assignedTo.name}` : "not assigned yet";
  const people = [...c.people, ...(r.assignedTo && !c.people.some((p) => p.id === r.assignedTo?.id) ? [r.assignedTo] : [])];
  const details: [string, ReactNode][] = [
    ["From", r.senderName], ...(r.clientName ? ([["Client", r.clientName]] as [string, ReactNode][]) : []), ...(r.outletName ? ([["Outlet", r.outletName]] as [string, ReactNode][]) : []),
    ["Type", SOURCE[r.source] ?? "Message"], ["Reference", r.reference], ["Status", STATUS[r.status].label], ["Assigned", r.assignedTo?.name ?? "Nobody yet"],
    ["Opened", full(r.createdAt)], ["First reply", full(r.firstReplyAt)], ...(c.earlier ? ([["Other conversations", r.clientName ? <Link key="o" href={`/admin/inbox?q=${encodeURIComponent(r.clientName)}`}>{c.earlier} with this client ›</Link> : `${c.earlier} with this client`]] as [string, ReactNode][]) : []),
  ];

  return (
    <div className="pa pa-dk-page flex h-full min-h-0 flex-col bg-[#faf9f7]">
      <Top titleText={SOURCE[r.source] ?? "Conversation"} onMore={() => setSheet("menu")} />
      <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-6" style={{ scrollbarWidth: "none" }}>
        <div className="flex flex-col gap-4">
          <div className="pa-card flex items-center gap-3 p-3.5">
            {r.clientName ? <span className="pa-tile-ic" style={{ width: 52, height: 52 }} aria-hidden="true">{svg(<><path d="M5 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15" /><path d="M15 10h3a1 1 0 0 1 1 1v9M3 20h18M8.5 8h3M8.5 12h3M8.5 16h3" /></>, 22)}</span> : <AdminAvatar name={r.senderName} size={52} />}
            {/* Status sits under the name, not beside it: long labels ("Waiting on sender") squeezed the name into a thin column on phones. */}
            <span className="min-w-0 flex-1">
              <span className="pa-nm" style={{ fontSize: 17, whiteSpace: "normal" }}>{title(r)}</span>
              <span className="pa-sub" style={{ whiteSpace: "normal" }}>{r.reference} · {assigned} · {ago(r.createdAt)}</span>
              <span className="mt-2 flex">{r.late && r.status !== "resolved" ? <span className="pa-chip ro"><span className="pa-dot" aria-hidden="true" />Late</span> : <span className={`pa-chip ${TONE[r.status]}`}><span className="pa-dot" aria-hidden="true" />{STATUS[r.status].label}</span>}</span>
            </span>
          </div>
          {r.late && r.status !== "resolved" ? <p className="m-0 text-[13px] font-semibold text-[#8a0f1e] pa-dk-late">Waiting {waited(r.waitingSince)} for a reply.</p> : null}
          <Messages items={c.messages} source={source} org={r.clientName} />
        </div>
      </div>

      {canManage ? (
        <form className="pa-foot" style={mode === "note" ? { background: "#fff7de", borderTopColor: "#e2c46b" } : undefined} onSubmit={(e: FormEvent) => { e.preventDefault(); void send(false); }}>
          {!r.canReply ? <p className="m-0 text-[13px] text-[#4a434c]">Website visitors have no account. Call or email them using the details above, then note what was agreed.</p> : null}
          {mode === "note" ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12.5px] font-bold text-[#8a6100]">Internal note · only Beeliv sees this</span>
              {r.canReply ? <button type="button" className="pa-link-btn" style={{ minHeight: 32 }} onClick={() => setMode("reply")}>Cancel</button> : null}
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <label className="sr-only" htmlFor="pa-reply">{mode === "note" ? "Internal note" : "Reply"}</label>
            <textarea id="pa-reply" className="pa-input" rows={1} value={text} maxLength={max} onChange={(e) => setText(e.target.value)} placeholder={mode === "note" ? "Write a note for your team…" : "Write a reply…"} />
            <button type="submit" className="pa-send" aria-label={mode === "note" ? "Add note" : "Send"} aria-disabled={busy || !typed}>{svg(<path d="M9 6l6 6-6 6" />, 20)}</button>
          </div>
          {r.status !== "resolved" ? (
            <button type="button" className="pa-link-btn" disabled={busy} onClick={() => (typed && mode === "reply" ? void send(true) : void setStatus("resolved"))}>{typed && mode === "reply" ? "Send and resolve" : "Mark as resolved"}</button>
          ) : null}
        </form>
      ) : null}

      <PaSheet title={sheet === "status" ? "Status" : sheet === "assign" ? "Assigned to" : sheet === "details" ? "Details" : sheet === "progress" ? "Request progress" : sheet === "escalate" ? "Escalate to Head of Operations" : "Conversation"} open={sheet !== null} onClose={close}>
        {sheet === "menu" ? (
          <>
            {canManage && r.canReply ? <PaSheetRow title={mode === "note" ? "Write a reply" : "Write an internal note"} sub={mode === "note" ? "Back to replying to the sender" : "Only Beeliv sees it"} onClick={() => { setMode(mode === "note" ? "reply" : "note"); close(); }} trailing={svg(<path d="M9 6l6 6-6 6" />, 16)} /> : null}
            {canManage ? <PaSheetRow title="Status" sub={STATUS[r.status].label} onClick={() => setSheet("status")} trailing={svg(<path d="M9 6l6 6-6 6" />, 16)} /> : null}
            {canManage && canAssignOthers ? <PaSheetRow title="Assigned to" sub={r.assignedTo?.name ?? "Nobody yet"} onClick={() => setSheet("assign")} trailing={svg(<path d="M9 6l6 6-6 6" />, 16)} /> : null}
            {canManage && inboxIsLive() && r.source === "request" ? <PaSheetRow title="Request progress" sub="The client sees this in their app" onClick={() => setSheet("progress")} trailing={svg(<path d="M9 6l6 6-6 6" />, 16)} /> : null}
            {canManage && jobHref ? <Link href={jobHref} className="block"><PaSheetRow title="Create job from this request" sub="Opens the job form already filled in" onClick={() => {}} trailing={svg(<path d="M9 6l6 6-6 6" />, 16)} /></Link> : null}
            <PaSheetRow title="Details" sub={r.reference} onClick={() => setSheet("details")} trailing={svg(<path d="M9 6l6 6-6 6" />, 16)} />
          </>
        ) : sheet === "status" ? (
          (["open", "waiting", "escalated", "resolved"] as const).map((s) => <PaSheetRow key={s} title={STATUS[s].label} selected={r.status === s} onClick={() => (s === "escalated" && r.status !== "escalated" ? setSheet("escalate") : void setStatus(s))} />)
        ) : sheet === "escalate" ? (
          <div className="flex flex-col gap-3 pt-2">
            <p className="m-0 text-[14px] text-[#4a434c]">They are alerted and can see the whole conversation, with your reason.</p>
            <label className="text-[14px] font-bold text-[#4a434c]" htmlFor="pa-why">Reason</label>
            <textarea id="pa-why" className="pa-fld" rows={3} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="What do they need to know?" />
            <button type="button" className="pa-pbtn" disabled={reason.trim().length < 3 || busy} onClick={() => { void setStatus("escalated", reason.trim()); setReason(""); }}>Escalate</button>
          </div>
        ) : sheet === "assign" ? (
          <>
            <PaSheetRow title="Nobody (unassigned)" selected={!r.assignedTo} onClick={() => { close(); void run(() => assignCase(r, null), "Unassigned"); }} />
            {people.map((p) => <PaSheetRow key={p.id} title={p.name} selected={r.assignedTo?.id === p.id} onClick={() => { close(); void run(() => assignCase(r, p.id), "Assigned"); }} />)}
          </>
        ) : sheet === "progress" ? (
          <>
            {REQUEST_STATUS.map((o) => <PaSheetRow key={o.value} title={o.label} selected={progress === o.value} onClick={() => setProgress(o.value)} />)}
            <button type="button" className="pa-pbtn mt-3" disabled={!progress || busy} onClick={() => void run(() => updateWorkforceRequest(r.id, progress as WorkforceRequestStatus, ""), "Request progress updated").then((ok) => ok && (setProgress(""), close()))}>Update progress</button>
          </>
        ) : sheet === "details" ? (
          <div className="pa-card mt-1" style={{ boxShadow: "none", border: "1px solid #f1eef3" }}>
            {details.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}
          </div>
        ) : null}
      </PaSheet>
    </div>
  );
}

function Messages({ items, source, org }: { items: CaseMessage[]; source: CaseSource | null; org: string }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-4 p-0">
      {items.map((m, i) => {
        const first = i === 0 || day(items[i - 1].at) !== day(m.at);
        return (
          <li key={m.id} className="flex flex-col gap-4">
            {first ? <span className="self-center pt-1 text-[12px] font-semibold text-[#625a64]">{dayLabel(m.at)}</span> : null}
            {i === 0 && m.kind === "inbound" && source ? (
              <SourceBlock s={source} footer={[m.by, org, time(m.at)].filter(Boolean).join(" · ")} />
            ) : m.kind === "system" ? (
              <span className="self-center text-center text-[12.5px] text-[#625a64]">{m.body} · {m.by}, {time(m.at)}</span>
            ) : m.kind === "note" ? (
              <div className="pa-bubble pa-note">
                <b className="block text-[12px] text-[#8a6100]">Internal note · only Beeliv sees this</b>
                <span className="break-words whitespace-pre-wrap">{m.body}</span>
                <div className="pa-bubble-meta">{m.by} · {time(m.at)}</div>
              </div>
            ) : (
              <div className={`pa-bubble ${m.kind === "reply" ? "pa-out" : "pa-in"}`}>
                <span className="break-words whitespace-pre-wrap">{m.body}</span>
                <div className="pa-bubble-meta">{(m.kind === "reply" ? ["You"] : [m.by, org]).filter(Boolean).join(" · ")} · {time(m.at)}</div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The enquiry / staff-request form as the sheet's card: small caps headings and label / value rows. */
function SourceBlock({ s, footer }: { s: CaseSource; footer: string }) {
  const enquiry = s.kind === "enquiry";
  const place = (v: string): [string, ReactNode][] => {
    const p = splitLocation(v);
    return p ? [["State", p.state], ["Capital / city", p.city], ["Local government", p.lga]] : [["Location", v]];
  };
  const otherPlace = s.recruitment?.location && s.recruitment.location !== s.location ? s.recruitment.location : "";
  const groups: [string, [string, ReactNode][]][] = enquiry
    ? [
        ["Contact", [["Name", s.name], ["Job title", s.jobTitle], ["Phone", s.phone ? <a key="p" href={`tel:${s.phone}`}>{s.phone}</a> : ""], ["Email", s.email ? <a key="e" href={`mailto:${s.email}`} className="break-all">{s.email}</a> : ""], ["Best time to call", s.bestTime]]],
        ["Business", [["Business name", s.business], ["Outlet", s.outlet], ...(s.location ? place(s.location) : [])]],
        ["What they need", [["Services", s.needs.map((n) => NEEDS[n] ?? n).join(", ")]]],
        ...(s.recruitment ? ([["Recruitment", [["Roles", s.recruitment.roles], ["Number needed", s.recruitment.headcount], ["Start date", sourceDate(s.recruitment.startDate)], ...(otherPlace ? place(otherPlace) : [])]]] as [string, [string, ReactNode][]][]) : []),
        ...(s.training ? ([["Training", [["Topics", s.training.topics], ["Team size", s.training.teamSize]]]] as [string, [string, ReactNode][]][]) : []),
      ]
    : [["Staff request", [["Role", s.role], ["Number needed", s.headcount], ["Department", s.department], ["Needed from", sourceDate(s.startDate)], ["Reason", s.reason], ["Progress", PROGRESS[s.progress] ?? s.progress]]]];
  return (
    <article className="pa-card self-stretch overflow-hidden">
      {groups.map(([g, items]) => {
        const shown = items.filter(([, v]) => v !== "" && v !== null && v !== undefined);
        return shown.length ? (
          <section key={g} className="border-t border-[#f3f0f5] pt-3 first:border-t-0">
            <h3 className="pa-cap m-0 px-3.5">{g}</h3>
            {shown.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}
          </section>
        ) : null;
      })}
      {s.message ? (
        <section className="border-t border-[#f3f0f5] px-3.5 py-3">
          <h3 className="pa-cap m-0 mb-1">{enquiry ? "Their message" : "Notes"}</h3>
          <p className="m-0 text-[14.5px] leading-[1.4] break-words whitespace-pre-wrap">{s.message}</p>
        </section>
      ) : null}
      <p className="m-0 border-t border-[#f3f0f5] px-3.5 py-2.5 text-[11.5px] text-[#625a64]">{footer}</p>
    </article>
  );
}
