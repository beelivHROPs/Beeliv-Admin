"use client";

/**
 * Stage 3 phone Approvals, from the design sheet:
 *   PA_Approvals  pills Waiting / Approved / Sent back, one card of rows (photo, name, "Offer · role · from HR", chip).
 *   PA_Approval   head card, the offer / request facts, link rows (applicant, documents on the person's page, offer),
 *                 floating Approve + Decline (Decline = Send back with a note / Reject, as desktop's menu).
 * Same hooks and writes as desktop (useApprovals, useApproval via the parent, decideApproval).
 */
import Link from "next/link";
import { useRef, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useUrlParams } from "@/components/admin/applicants/url";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useApprovals } from "@/lib/admin/ops/hooks";
import type { ApprovalDecision, ApprovalDetail, ApprovalQuery, ApprovalRow, ApprovalStatus } from "@/lib/admin/ops/types";
import { timeAgo } from "@/lib/client/format";
import { approvalHref, applicantRecordHref, DECISION_PAST, formatIsoDate, isKind, isTab, KIND_LABEL, offerRecordHref, TAB_LABEL, TAB_ORDER, waitingText } from "./meta";

const STEP = 30;
const CHIP: Record<ApprovalStatus, { tone: string; text: string }> = { waiting: { tone: "wn", text: "Waiting" }, approved: { tone: "ok", text: "Approved" }, "sent-back": { tone: "mu", text: "Sent back" }, rejected: { tone: "ro", text: "Rejected" } };
const CHEVRON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;

function Chip({ s }: { s: ApprovalStatus }) {
  return <span className={`pa-chip ${CHIP[s].tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{CHIP[s].text}</span>;
}
function Box({ children }: { children: React.ReactNode }) {
  return <div className="pa-card"><p className="pa-empty">{children}</p></div>;
}

export function PhoneApprovals() {
  const url = useUrlParams();
  const rawTab = url.get("tab");
  const rawKind = url.get("type");
  const [tick, setTick] = useState(0);
  void tick;
  const query: ApprovalQuery = { search: url.get("q"), tab: isTab(rawTab) ? rawTab : "waiting", kind: isKind(rawKind) ? rawKind : "", clientId: url.get("client") };
  const live = useApprovals(query);
  const [last, setLast] = useState<typeof live.data>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  const [limit, setLimit] = useState(STEP);
  const [text, setText] = useState(query.search);
  const [filters, setFilters] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (p: Record<string, string | undefined>) => { url.set(p); setLimit(STEP); setTick((t) => t + 1); };
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => set({ q: v.trim() || undefined }), 250); };
  const narrowed = [query.kind, query.clientId].filter(Boolean).length;

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search applicant, role or client" placeholder="Search name or role" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div role="group" aria-label="Filter" className="pa-pills">
        {TAB_ORDER.map((t) => <button key={t} type="button" className="pa-pill" aria-pressed={query.tab === t} onClick={() => set({ tab: t === "waiting" ? undefined : t })}>{TAB_LABEL[t]}{page && (t === "waiting" || page.tabCounts[t]) ? ` ${page.tabCounts[t]}` : ""}</button>)}
      </div>
      {live.status === "restricted" ? <Box>Only Operations can open Approvals.</Box>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Approvals could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.workspaceEmpty ? <Box>Nothing to approve yet. When HR submits a selection or an offer, it shows here.</Box>
        : page.total === 0 ? <Box>{narrowed || query.search ? "Nothing matches. Try another name or clear the filters." : query.tab === "waiting" ? "You're all caught up. Nothing is waiting for you." : `Nothing ${TAB_LABEL[query.tab].toLowerCase()} yet.`}</Box>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.slice(0, limit).map((r: ApprovalRow) => (
                <Link key={r.id} href={approvalHref(r.id)} className="pa-row">
                  <AdminAvatar name={r.applicant.name} photoUrl={r.applicant.photoUrl} placementId={r.applicant.id} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block">{r.applicant.name}</span>
                    <span className="pa-sub block">{KIND_LABEL[r.kind]} · {r.role} · {r.status === "waiting" ? `from ${r.submittedBy.split(/\s+/)[0]}` : r.decidedAt ? timeAgo(r.decidedAt) : r.client}</span>
                  </span>
                  <Chip s={r.status} />
                </Link>
              ))}
            </div>
            {limit < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={() => setLimit((n) => n + STEP)}>Show more</button></div> : null}
          </>
        )}
      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn" onClick={() => setFilters(false)}>Done</button>}>
        <p className="pa-cap mt-1">Type</p>
        <PaSheetRow title="Selections and offers" selected={!query.kind} onClick={() => set({ type: undefined })} />
        <PaSheetRow title="Selections" selected={query.kind === "selection"} onClick={() => set({ type: "selection" })} />
        <PaSheetRow title="Offers" selected={query.kind === "offer"} onClick={() => set({ type: "offer" })} />
        {page && page.facets.clients.length > 1 ? (<><p className="pa-cap mt-4">Client</p><PaSheetRow title="All clients" selected={!query.clientId} onClick={() => set({ client: undefined })} />{page.facets.clients.map((c) => <PaSheetRow key={c.id} title={c.name} selected={query.clientId === c.id} onClick={() => set({ client: c.id })} />)}</>) : null}
      </PaSheet>
    </div>
  );
}

/** One approval on phone. `decide` / `approve` come from the desktop view so the writes, sounds and conflict handling stay one copy. */
export function PhoneApproval({ a, busy, notice, onApprove, onAsk }: { a: ApprovalDetail; busy: boolean; notice: React.ReactNode; onApprove: () => void; onAsk: (d: Exclude<ApprovalDecision, "approve">) => void }) {
  const [decline, setDecline] = useState(false);
  const canApprove = a.allowedDecisions.includes("approve");
  const canBack = a.allowedDecisions.includes("send-back");
  const canReject = a.allowedDecisions.includes("reject");
  const deciding = canApprove || canBack || canReject;
  const verified = a.documents.filter((d) => d.state === "verified").length;
  const scores = [...a.interviews.map((s) => `${s.label} ${s.score}`), ...a.tests.map((s) => `${s.label} ${s.score}`)].slice(0, 2).join(" · ");
  const facts = a.offerTerms ?? a.applicantFacts;
  return (
    <div className="pa pa-body" style={{ gap: 12, paddingBottom: deciding ? 150 : undefined }}>
      <div className="pa-card flex items-center gap-3 p-3.5">
        <AdminAvatar name={a.applicant.name} photoUrl={a.applicant.photoUrl} placementId={a.applicant.id} size={52} />
        <span className="min-w-0 flex-1"><span className="pa-nm block text-[17px]! leading-tight">{a.applicant.name}</span><span className="pa-sub mt-0.5 block whitespace-normal! leading-snug">{KIND_LABEL[a.kind]} · {a.role} · {a.client}</span></span>
        <Chip s={a.status} />
      </div>
      {notice}
      {a.decision ? (
        <div className="pa-card p-3.5">
          <p className="pa-nm">{DECISION_PAST[a.decision.decision]} by {a.decision.by}</p>
          <p className="pa-sub whitespace-normal!">{formatIsoDate(a.decision.at)}{a.decision.note ? ` · ${a.decision.note}` : ""}</p>
        </div>
      ) : null}
      <p className="pa-cap" style={{ marginBottom: -6 }}>{a.offerTerms ? "Offer" : "Selection"}</p>
      <div className="pa-card">
        {facts.filter((f) => !/^(role|client and outlet)$/i.test(f.label)).map((f) => <div key={f.label} className="pa-kv"><span>{f.label}</span><b>{f.value}</b></div>)}
        {a.offerPay?.map((p) => <div key={p.key} className="pa-kv"><span>{p.label}</span><b>{p.value}</b></div>)}
        <div className="pa-kv"><span>Sent by</span><b>{a.submittedBy} · {a.status === "waiting" ? waitingText(a.submittedAt).replace(/^Waiting /, "").replace(/^since /, "") : timeAgo(a.submittedAt)}</b></div>
      </div>
      <p className="pa-cap" style={{ marginBottom: -6 }}>HR recommendation</p>
      <div className="pa-card p-3.5">
        <p className="pa-nm">{a.recommendation.verdict} <span className="font-normal text-(--ap-muted)">by {a.recommendation.by}</span></p>
        {a.recommendation.note ? <p className="mt-1 text-[14.5px] leading-snug break-words">{a.recommendation.note}</p> : null}
      </div>
      <div className="pa-card">
        <Link href={applicantRecordHref(a.applicant.id)} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block">Applicant summary</span><span className="pa-sub block">{scores || "No scores recorded"}</span></span>{CHEVRON}</Link>
        <Link href={`${applicantRecordHref(a.applicant.id)}?tab=documents`} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block">Documents</span><span className="pa-sub block">{a.documents.length ? `${verified} of ${a.documents.length} verified · NIN hidden` : "None yet"}</span></span>{CHEVRON}</Link>
        {a.offerId ? <Link href={offerRecordHref(a.offerId)} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block">Offer letter preview</span></span>{CHEVRON}</Link> : null}
      </div>
      {a.tests.length + a.interviews.length > 0 ? (
        <>
          <p className="pa-cap" style={{ marginBottom: -6 }}>Scores</p>
          <div className="pa-card">{[...a.interviews, ...a.tests].map((s) => <div key={s.id} className="pa-kv"><span>{s.label}<span className="block text-[12.5px]">{s.detail}</span></span><b>{s.score}</b></div>)}</div>
        </>
      ) : null}
      {a.history.length ? (
        <>
          <p className="pa-cap" style={{ marginBottom: -6 }}>History</p>
          <div className="pa-card">{a.history.map((h) => <div key={h.id} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block whitespace-normal!">{h.action}</span><span className="pa-sub mt-0.5 block whitespace-normal! leading-snug">{h.actor} · {timeAgo(h.at)}{h.reason ? ` · ${h.reason}` : ""}</span></span></div>)}</div>
        </>
      ) : null}
      {deciding ? (
        <div className="pa-foot pa-foot-bare flex flex-col gap-2">
          {canApprove ? <button type="button" className="pa-pbtn" disabled={busy} onClick={onApprove}>Approve</button> : null}
          {canBack || canReject ? <button type="button" className="pa-gbtn w-full justify-center" disabled={busy} onClick={() => setDecline(true)}>Decline</button> : null}
        </div>
      ) : null}
      <PaSheet title="Decline" open={decline} onClose={() => setDecline(false)}>
        {canBack ? <PaSheetRow title="Send back with a note" sub="HR fixes it and submits again" onClick={() => { setDecline(false); onAsk("send-back"); }} /> : null}
        {canReject ? <PaSheetRow title="Reject" sub="The request is closed; the record is kept" onClick={() => { setDecline(false); onAsk("reject"); }} /> : null}
      </PaSheet>
    </div>
  );
}
