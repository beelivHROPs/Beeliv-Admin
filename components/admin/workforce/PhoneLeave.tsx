"use client";

/**
 * Stage 3 phone Leave (PA_Leave / PA_LeaveReq), built only from the approved phone pieces (pa.css).
 * List: pills, one card of rows (photo, name, "type · dates · days", badge right, arrow). A row opens the
 * request as its own page (?open=<id>), never a drawer. Declining asks for the reason on its own page
 * (?open=<id>&decline=1). Desktop keeps LeaveQueue's table and sheets.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaHead } from "@/components/admin/phone/PaHead";
import { PaSkeleton } from "@/components/admin/phone/PaSkeleton";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import type { LeavePage, LeaveRow, LeaveStatus, LeaveTab } from "@/lib/admin/workforce/types";
import { HistoryList, leaveRange, stamp } from "./parts";
import { WhoIsOff } from "./WhoIsOff";
import "@/components/admin/phone/pa.css";

const LABEL: Record<LeaveStatus, string> = { pending: "To decide", approved: "Approved", declined: "Declined", cancelled: "Cancelled" };
const TONE: Record<LeaveStatus, ChipTone> = { pending: "warn", approved: "ok", declined: "bad", cancelled: "mute" };
const PA_TONE: Record<LeaveStatus, string> = { pending: "wn", approved: "ok", declined: "ro", cancelled: "mu" };
const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-faint)">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

const Cap = ({ children }: { children: ReactNode }) => <div className="pa-cap" style={{ marginBottom: -6 }}>{children}</div>;

type Props = {
  page: LeavePage;
  tab: LeaveTab;
  onTab: (t: LeaveTab) => void;
  search: { value: string; onChange: (v: string) => void };
  busy: boolean;
  onApprove: (r: LeaveRow) => Promise<boolean>;
  onDecline: (r: LeaveRow, reason: string) => Promise<boolean>;
  onMore: (() => void) | null;
  balanceLine: (r: LeaveRow) => ReactNode;
  overBalance: (r: LeaveRow) => string | null;
  onShowApproved: () => void;
  /** Request not in the loaded tab: look through the other tabs. */
  onFind: () => void;
  findDone: boolean;
  loading: boolean;
};

export function PhoneLeave(p: Props) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const openId = params.get("open");
  const [off, setOff] = useState(false);
  const r0 = openId ? p.page.rows.find((x) => x.id === openId) : undefined;
  const { onFind, findDone, loading, page } = p;
  // Once per loaded page: if the request is not in it, try the next tab.
  const tried = useRef<LeavePage | null>(null);
  useEffect(() => {
    if (!openId || r0 || loading || findDone || tried.current === page) return;
    tried.current = page;
    onFind();
  }, [openId, r0, loading, findDone, page, onFind]);

  if (openId) {
    const r = r0;
    if (!r) return findDone && !loading ? <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">This leave request was not found, or it is outside your access.</p></div></div> : <PaSkeleton kind="detail" label="Loading leave request" />;
    if (params.get("decline") === "1") return <DeclinePage r={r} busy={p.busy} onSubmit={async (reason) => { if (await p.onDecline(r, reason)) router.replace(pathname); }} />;
    return (
      <RequestPage
        r={r}
        canApprove={p.page.canApprove}
        busy={p.busy}
        balance={p.balanceLine(r)}
        over={p.overBalance(r)}
        onApprove={async () => { if (await p.onApprove(r)) router.back(); }}
        onDecline={() => router.push(`${pathname}?open=${encodeURIComponent(r.id)}&decline=1`)}
      />
    );
  }

  const pills: [LeaveTab, string, number][] = [
    ["pending", "To decide", p.page.tabCounts.pending],
    ["approved", "Approved", p.page.tabCounts.approved],
    ["declined", "Declined", p.page.tabCounts.declined],
  ];

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      {/* ONE segmented tab (Jobs pattern, locked 2026-12-21). */}
      <div role="group" aria-label="Leave view" className="pa-seg">
        {pills.map(([k, label, n]) => (
          <button key={k} type="button" aria-pressed={!off && p.tab === k} onClick={() => { setOff(false); p.onTab(k); }}>
            {label}{n ? ` ${n}` : ""}
          </button>
        ))}
        <button type="button" aria-pressed={off} onClick={() => setOff(true)}>Who&rsquo;s off</button>
      </div>

      {off ? (
        <WhoIsOff
          onViewRequest={(id) => {
            p.onShowApproved();
            router.push(`${pathname}?open=${encodeURIComponent(id)}`);
          }}
        />
      ) : (
        <>
          <label className="pa-search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input type="search" value={p.search.value} onChange={(e) => p.search.onChange(e.target.value)} placeholder="Search staff or leave type" aria-label="Search leave requests" />
          </label>
          {p.page.rows.length === 0 ? (
            <div className="pa-card"><p className="pa-empty">{p.search.value ? "No requests match your search." : p.tab === "pending" ? "No leave requests waiting." : p.tab === "approved" ? "No approved leave." : "No declined requests."}</p></div>
          ) : (
            <div className="pa-card overflow-hidden">
              {p.page.rows.map((r) => (
                <button key={r.id} type="button" className="pa-row w-full text-left" onClick={() => router.push(`${pathname}?open=${encodeURIComponent(r.id)}`)}>
                  <AdminAvatar name={r.staff.name} photoUrl={r.staff.photoUrl} personId={r.staff.id} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block truncate">{r.staff.name}</span>
                    <span className="pa-sub block truncate">{r.type.replace(/ leave$/i, "")} · {leaveRange(r.startDate, r.endDate)} · {daysText(r.days)}</span>
                  </span>
                  <StatusChip tone={TONE[r.status]}>{LABEL[r.status]}</StatusChip>
                  <Arrow />
                </button>
              ))}
            </div>
          )}
          {p.onMore ? <button type="button" className="pa-gbtn w-full justify-center" onClick={p.onMore}>Show more</button> : null}
        </>
      )}
    </div>
  );
}

function RequestPage({ r, canApprove, busy, balance, over, onApprove, onDecline }: { r: LeaveRow; canApprove: boolean; busy: boolean; balance: ReactNode; over: string | null; onApprove: () => void; onDecline: () => void }) {
  const decidable = r.status === "pending" && canApprove;
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <h1 className="pa-h1 text-[24px]!">Leave request</h1>
      <PaHead avatar={<AdminAvatar name={r.staff.name} photoUrl={r.staff.photoUrl} personId={r.staff.id} size={48} />} name={r.staff.name} sub={`${r.outlet} · ${r.client}`} chip={[LABEL[r.status], PA_TONE[r.status]]} />
      <Cap>Request</Cap>
      <div className="pa-card">
        <div className="pa-kv"><span>Type</span><b>{r.type}</b></div>
        <div className="pa-kv"><span>Dates</span><b>{leaveRange(r.startDate, r.endDate)} ({daysText(r.days)})</b></div>
        {balance ? <div className="pa-kv"><span>Balance</span><b>{balance}</b></div> : null}
        <div className="pa-kv"><span>Asked</span><b>{stamp(r.submittedAt)}</b></div>
        {r.attachmentName ? <div className="pa-kv"><span>Attachment</span><b>{r.attachmentName}</b></div> : null}
        {r.decidedBy ? <div className="pa-kv"><span>Decided by</span><b>{r.decidedBy}</b></div> : null}
      </div>
      {r.status === "pending" && over ? <p role="note" className="rounded-xl bg-(--ap-warn-bg) px-3.5 py-2.5 text-[14px] font-semibold text-(--ap-warn)">{over}</p> : null}
      <Cap>Reason</Cap>
      <div className="pa-card"><p className="m-0 px-3.5 py-3 text-[14.5px] text-(--ap-ink)">{r.reason ?? "No reason given."}</p></div>
      {r.decisionNote ? (
        <>
          <Cap>Decision note</Cap>
          <div className="pa-card"><p className="m-0 px-3.5 py-3 text-[14.5px] text-(--ap-ink)">{r.decisionNote}</p></div>
        </>
      ) : null}
      <Cap>History</Cap>
      <div className="pa-card px-3.5 py-3"><HistoryList history={r.history} empty="No history yet." /></div>
      {r.status === "pending" && !canApprove ? <p className="pa-sub">Your account can view leave but not decide it.</p> : null}
      {decidable ? (
        <div className="flex flex-col gap-2.5 pt-1">
          <button type="button" disabled={busy} onClick={onApprove} className="pa-pbtn w-full justify-center">Approve</button>
          <button type="button" disabled={busy} onClick={onDecline} className="pa-gbtn w-full justify-center">Decline</button>
        </div>
      ) : null}
    </div>
  );
}

function DeclinePage({ r, busy, onSubmit }: { r: LeaveRow; busy: boolean; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const ok = reason.trim().length > 0;
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div>
        <h1 className="pa-h1 text-[24px]!">Decline request</h1>
        <p className="pa-sub mt-1">{r.staff.name} · {r.type} · {leaveRange(r.startDate, r.endDate)}</p>
      </div>
      <label className="flex flex-col gap-2">
        <span className="pa-cap">Reason for declining</span>
        <textarea className="pa-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tell them why. They see this reason." />
      </label>
      <button type="button" disabled={busy || !ok} onClick={() => onSubmit(reason.trim())} className="pa-pbtn w-full justify-center">Decline request</button>
    </div>
  );
}
