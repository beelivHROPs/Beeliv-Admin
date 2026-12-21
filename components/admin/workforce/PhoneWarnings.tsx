"use client";

/**
 * Stage 3 phone Warnings (PA_Warnings / PA_WarnNew), approved phone pieces only (pa.css): status pills, search,
 * one card of rows (photo, name, "type · level · date", badge right, arrow), "Issue warning" as a quiet pill at
 * the end. Issuing is its own page (?view=new), never a drawer. Desktop keeps WarningsList's table and sheet.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaHead } from "@/components/admin/phone/PaHead";
import type { WarningDetail, WarningsPage, WarningStatus, WarningTab } from "@/lib/admin/workforce/types";
import { HistoryList, WARNING_LABEL, WarningStatusChip, dayLabelOf, staffHref, stamp, warningHref } from "./parts";
import { IssueSheet } from "./WarningsList";
import "@/components/admin/phone/pa.css";

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-faint)">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

type Props = {
  page: WarningsPage;
  tab: WarningTab;
  onTab: (t: WarningTab) => void;
  search: { value: string; onChange: (v: string) => void };
  onMore: (() => void) | null;
  onIssued: (name: string) => void;
  onFailed: () => void;
};

export function PhoneWarnings(p: Props) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  if (params.get("view") === "new" && p.page.canIssue) {
    return (
      <IssueSheet
        asPage
        options={p.page.options}
        onClose={() => router.back()}
        onIssued={(name) => { p.onIssued(name); router.replace(pathname); }}
        onFailed={() => { p.onFailed(); router.replace(pathname); }}
      />
    );
  }

  const pills: [WarningTab, string, number][] = [
    ["all", "All", p.page.tabCounts.all],
    ["issued", "Issued", p.page.tabCounts.issued],
    ["acknowledged", "Acknowledged", p.page.tabCounts.acknowledged],
    ["disputed", "Disputed", p.page.tabCounts.disputed],
    ["withdrawn", "Withdrawn", p.page.tabCounts.withdrawn],
  ];

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div role="group" aria-label="Status" className="pa-pills">
        {pills.map(([k, label, n]) => (
          <button key={k} type="button" className="pa-pill" aria-pressed={p.tab === k} onClick={() => p.onTab(k)}>
            {label} {n}
          </button>
        ))}
      </div>
      <label className="pa-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
        <input type="search" value={p.search.value} onChange={(e) => p.search.onChange(e.target.value)} placeholder="Search staff or type" aria-label="Search warnings" />
      </label>
      {p.page.rows.length === 0 ? (
        <div className="pa-card"><p className="pa-empty">{p.search.value ? "No warnings match your search." : "No warnings here."}</p></div>
      ) : (
        <div className="pa-card overflow-hidden">
          {p.page.rows.map((r) => (
            <Link key={r.id} href={warningHref(r.id)} className="pa-row">
              <AdminAvatar name={r.staff.name} photoUrl={r.staff.photoUrl} personId={r.staff.id} size={40} />
              <span className="min-w-0 flex-1">
                <span className="pa-nm block truncate">{r.staff.name}</span>
                <span className="pa-sub block truncate">{r.type} · {r.severity.toLowerCase()} · {dayLabelOf(r.effectiveDate)}</span>
              </span>
              <WarningStatusChip status={r.status} />
              <Arrow />
            </Link>
          ))}
        </div>
      )}
      {p.onMore ? <button type="button" className="pa-gbtn w-full justify-center" onClick={p.onMore}>Show more</button> : null}
      {p.page.canIssue ? (
        <button type="button" className="pa-gbtn self-start" onClick={() => router.push(`${pathname}?view=new`)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Issue warning
        </button>
      ) : null}
    </div>
  );
}

/* ---------- One warning (PA_Warning): header, Warning facts card, what happened, History row; Withdraw at the end. ---------- */
const PA_TONE: Record<WarningStatus, string> = { issued: "wn", acknowledged: "ok", disputed: "ro", withdrawn: "mu" };
const Cap = ({ children }: { children: ReactNode }) => <div className="pa-cap" style={{ marginBottom: -6 }}>{children}</div>;
const Para = ({ children }: { children: ReactNode }) => <div className="pa-card"><p className="m-0 px-3.5 py-3 text-[14.5px] leading-snug text-(--ap-ink)">{children}</p></div>;

export function PhoneWarning({ w, busy, onWithdraw }: { w: WarningDetail; busy: boolean; onWithdraw: (reason: string) => Promise<boolean> }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view = params.get("view");
  const [reason, setReason] = useState("");

  if (view === "history") {
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div>
          <h1 className="pa-h1 text-[24px]!">History</h1>
          <p className="pa-sub mt-1">{w.staff.name} · {w.type}</p>
        </div>
        <div className="pa-card px-3.5 py-3"><HistoryList history={w.history} empty="Nothing has happened to this record yet." /></div>
      </div>
    );
  }
  if (view === "withdraw" && w.canWithdraw) {
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div>
          <h1 className="pa-h1 text-[24px]!">Withdraw warning</h1>
          <p className="pa-sub mt-1">It stays in the history as withdrawn.</p>
        </div>
        <label className="flex flex-col gap-2">
          <span className="pa-cap">Reason for withdrawing</span>
          <textarea className="pa-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Say why it is being withdrawn." />
        </label>
        <button type="button" disabled={busy || !reason.trim()} onClick={async () => { if (await onWithdraw(reason.trim())) router.replace(pathname); }} className="pa-pbtn">Withdraw warning</button>
      </div>
    );
  }

  const ack = w.ack === "acknowledged" && w.acknowledgedAt ? `Yes, ${stamp(w.acknowledgedAt)}` : w.ack === "awaiting" ? "Waiting for staff" : "Not asked";
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <h1 className="pa-h1 text-[24px]!">Warning</h1>
      <PaHead avatar={<AdminAvatar name={w.staff.name} photoUrl={w.staff.photoUrl} personId={w.staff.id} size={48} />} name={w.staff.name} sub={`${w.outlet} · ${w.client}`} chip={[WARNING_LABEL[w.status], PA_TONE[w.status]]} />
      <Cap>Warning</Cap>
      <div className="pa-card">
        <div className="pa-kv"><span>Type</span><b>{w.type}</b></div>
        <div className="pa-kv"><span>Level</span><b>{w.severity}</b></div>
        <div className="pa-kv"><span>Issued</span><b>{dayLabelOf(w.effectiveDate)} by {w.issuedBy}</b></div>
        <div className="pa-kv"><span>Acknowledged</span><b>{ack}</b></div>
        <div className="pa-kv"><span>Reference</span><b>{w.reference}</b></div>
      </div>
      <Para>{w.details}</Para>
      {w.disputeNote ? (
        <>
          <Cap>{w.staff.name}&rsquo;s reply</Cap>
          <Para>{w.disputeNote}</Para>
        </>
      ) : null}
      {w.withdrawnReason ? (
        <>
          <Cap>Reason withdrawn</Cap>
          <Para>{w.withdrawnReason}</Para>
        </>
      ) : null}
      <div className="pa-card overflow-hidden">
        <Link href={staffHref(w.staff.id)} className="pa-row">
          <span className="pa-tile-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg></span>
          <span className="min-w-0 flex-1"><span className="pa-nm block truncate">Staff record</span></span>
          <Arrow />
        </Link>
        <button type="button" className="pa-row w-full text-left" onClick={() => router.push(`${pathname}?view=history`)}>
          <span className="pa-tile-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" /></svg></span>
          <span className="min-w-0 flex-1"><span className="pa-nm block truncate">History</span><span className="pa-sub block truncate">{w.history.length} {w.history.length === 1 ? "entry" : "entries"}</span></span>
          <Arrow />
        </button>
      </div>
      {w.canWithdraw ? <button type="button" disabled={busy} onClick={() => router.push(`${pathname}?view=withdraw`)} className="pa-gbtn w-full justify-center">Withdraw warning</button> : null}
    </div>
  );
}
