"use client";

/**
 * A client's own requests and support messages on the client page (desktop Requests card + phone Requests tab). Read from
 * the same Inbox list as the Inbox page (live on live, sample on localhost), narrowed to this client. Each row opens its
 * own Inbox conversation; "See all" opens the Inbox filtered to this client's requests.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusChip } from "@/components/client/StatusChip";
import { SOURCE, STATUS, dayLabel } from "@/components/admin/inbox/InboxScreen";
import { chipOf } from "@/components/admin/inbox/PhoneInbox";
import { listCases, subscribeCases, type CaseRow } from "@/lib/admin/inbox/cases";
import { inboxItemHref } from "@/lib/admin/links";
import type { ClientDetail } from "@/lib/admin/clients/types";


const SHOW = 6;
/** Every conversation with this client (requests and support), searched to its name. */
const clientInboxHref = (name: string) => `/admin/inbox?q=${encodeURIComponent(name)}`;

/** This client's conversations, newest first. null while loading; [] when none (or the Inbox could not load). */
function useClientCases(c: ClientDetail): CaseRow[] | null {
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  useEffect(() => {
    let on = true;
    const load = () =>
      listCases("all", c.name)
        .then((l) => on && setRows(l.items.filter((r) => (r.clientId ? r.clientId === c.id : r.clientName === c.name))))
        .catch(() => on && setRows((was) => was ?? []));
    void load();
    const off = subscribeCases(() => void load());
    return () => {
      on = false;
      off();
    };
  }, [c.id, c.name]);
  return rows;
}

const typeOf = (r: CaseRow) => SOURCE[r.source] ?? "Message";

export function ClientRequestsCard({ c }: { c: ClientDetail }) {
  const rows = useClientCases(c);
  const all = clientInboxHref(c.name);
  return (
    <section className="min-w-0">
      {rows === null ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading requests">{[0, 1, 2].map((i) => <div key={i} className="ap-shimmer h-14 rounded-xl" />)}</div>
      ) : rows.length === 0 ? (
        <p className="text-[14px] leading-snug text-(--ap-ink-2)">No requests or messages from {c.name} yet. When they send one from the Client app it shows here and in the Inbox.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.slice(0, SHOW).map((r) => (
            <li key={r.id} className="border-t border-(--ap-line-2) first:border-t-0">
              <Link href={inboxItemHref(r.id)} className="flex items-center gap-3 py-3 hover:bg-(--ap-line-2)/40">
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-[15px] text-(--ap-ink)">{r.subject}</b>
                  <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{typeOf(r)} · {r.reference} · {dayLabel(r.lastMessageAt)}</span>
                </span>
                <StatusChip tone={r.late && r.status !== "resolved" ? "bad" : STATUS[r.status].tone}>{r.late && r.status !== "resolved" ? "Waiting 4h+" : STATUS[r.status].label}</StatusChip>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={all} className="ap-btn ap-btn-s mt-4 h-11 px-5 text-[15px] font-semibold">
        {rows && rows.length > SHOW ? `See all ${rows.length} in Inbox` : "Open in Inbox"}
      </Link>
    </section>
  );
}

export function PhoneClientRequests({ c }: { c: ClientDetail }) {
  const rows = useClientCases(c);
  return (
    <div className="flex flex-col gap-3">
      <div className="pa-card overflow-hidden">
        {rows === null ? (
          [0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="flex-1"><span className="ap-shimmer block h-3.5 w-3/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-2/5 rounded" /></span></div>)
        ) : rows.length === 0 ? (
          <p className="pa-empty">No requests or messages from {c.name} yet.</p>
        ) : (
          rows.slice(0, SHOW).map((r) => {
            const chip = chipOf(r);
            return (
              <Link key={r.id} href={inboxItemHref(r.id)} prefetch={false} className="pa-row">
                <span className="min-w-0 flex-1"><span className="pa-nm block truncate">{r.subject}</span><span className="pa-sub block truncate">{typeOf(r)} · {dayLabel(r.lastMessageAt)}</span></span>
                <span className={`pa-chip ${chip.tone}`}><span className="pa-dot" aria-hidden="true" />{chip.text}</span>
              </Link>
            );
          })
        )}
      </div>
      <div className="pa-more"><Link href={clientInboxHref(c.name)} className="pa-gbtn">{rows && rows.length > SHOW ? `See all ${rows.length} in Inbox` : "Open in Inbox"}</Link></div>
    </div>
  );
}
