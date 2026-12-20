"use client";

/**
 * Stage 3 phone Notifications, translated from the design sheet (project/PA_Notifications.dc.html). Lead-approved
 * decisions (2026-12-20):
 *   New N / Earlier ............ the sheet's toggle: New = unread, Earlier = already read (together = desktop "All")
 *   Mark all as read ........... small link above the list, only while something is new
 *   row ........................ sheet row; square tile with an icon by type (tick / bell / alert / info)
 *   right side ................. "New" chip, "Urgent" (red) when unread + urgent, arrow once read
 *   tap ........................ marks read and opens its record (no record: marks read only, no arrow)
 *   Show more .................. under the list (live paging)
 *   sound + settings ........... small card with the sheet's switch (PA_VacSettings) and a settings link
 *   empty / error .............. one line in the card; See earlier / Try again
 */
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import "@/components/admin/phone/pa.css";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { relativeTime } from "@/components/shared/notifications/meta";
import { useNotifications } from "@/lib/admin/hooks";
import { setSoundPrefs, useSoundPrefs } from "@/lib/admin/sound";
import { fromAdmin } from "@/lib/notifications/adapters";
import { useLiveNotifications } from "@/lib/notifications/live";
import type { SharedNotification } from "@/lib/notifications/types";
import { useAuthLive } from "@/lib/ui/auth-live";
import { NotificationsBody } from "./NotificationsBody";

/** /admin/notifications: the sheet's screen on phones, the desktop list otherwise. */
export function NotificationsEntry() {
  const phone = useIsPhone();
  const live = useAuthLive();
  if (phone === null) return null;
  if (!phone) return <NotificationsBody />;
  return live ? <LivePhone /> : <SamplePhone />;
}

type Feed = {
  status: "loading" | "ready" | "error" | "restricted" | string;
  items: SharedNotification[];
  retry: () => void;
  open: (n: SharedNotification) => void;
  markAll: () => void;
  more?: { has: boolean; loading: boolean; load: () => void };
};

function LivePhone() {
  const live = useLiveNotifications("admin");
  return (
    <PhoneNotifications feed={{
      status: live.status, items: live.items, retry: live.retry,
      open: (n) => { if (n.readAt === null) void live.markRead(n.id); },
      markAll: () => void live.markAllRead().catch(() => undefined),
      more: { has: live.hasMore, loading: live.loadingMore, load: () => void live.loadMore() },
    }} />
  );
}

/** Localhost only: the sample feed, read state kept on screen. */
function SamplePhone() {
  const sample = useNotifications();
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [allRead, setAllRead] = useState(false);
  const items = useMemo(() => (sample.data ?? []).map((n) => {
    const s = fromAdmin(n);
    return s.readAt || !(allRead || seen.has(n.id)) ? s : { ...s, readAt: s.createdAt };
  }), [sample.data, seen, allRead]);
  return <PhoneNotifications feed={{ status: sample.status, items, retry: sample.retry, open: (n) => setSeen((s) => new Set(s).add(n.id)), markAll: () => setAllRead(true) }} />;
}

const svg = (d: ReactNode, size = 18) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICON: Record<SharedNotification["severity"], ReactNode> = {
  success: svg(<path d="M5 12l5 5 9-10" />),
  attention: svg(<><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
  urgent: svg(<><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17v.5" /></>),
  info: svg(<><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.5" /></>),
};
const Chev = () => svg(<path d="M9 6l6 6-6 6" />, 16);

function Row({ n, onOpen }: { n: SharedNotification; onOpen: () => void }) {
  const unread = n.readAt === null;
  const inner = (
    <>
      <span className={`pa-tile-ic${n.severity === "urgent" ? " ro" : " soft"}`} aria-hidden="true">{ICON[n.severity] ?? ICON.info}</span>
      <span className="min-w-0 flex-1">
        <span className="pa-nm" style={unread ? undefined : { fontWeight: 600 }}>{n.title}</span>
        <span className="pa-sub line-clamp-2" style={{ whiteSpace: "normal", marginTop: 2 }}>{[n.body, relativeTime(n.createdAt)].filter(Boolean).join(" · ")}</span>
      </span>
      {unread ? (
        n.severity === "urgent" ? <span className="pa-chip ro"><span className="pa-dot" aria-hidden="true" />Urgent</span> : <span className="pa-chip in"><span className="pa-dot" aria-hidden="true" />New</span>
      ) : n.href ? <span className="flex-none text-[#1f1a20]"><Chev /></span> : null}
    </>
  );
  return n.href ? (
    <Link href={n.href} className="pa-row" onClick={onOpen}>{inner}</Link>
  ) : (
    <button type="button" className="pa-row w-full border-x-0 border-b-0 bg-transparent text-left font-[inherit]" onClick={onOpen} aria-label={unread ? `${n.title}, mark as read` : n.title}>{inner}</button>
  );
}

function SoundCard() {
  const sound = useSoundPrefs();
  return (
    <div className="pa-card">
      <div className="pa-row">
        <span className="min-w-0 flex-1"><span className="pa-nm" style={{ fontSize: 15, whiteSpace: "normal" }}>Sound on this phone</span><span className="pa-sub" style={{ whiteSpace: "normal" }}>Important updates always reach you.</span></span>
        <button type="button" role="switch" aria-checked={sound.on} aria-label="Sound on this phone" className="pa-switch" onClick={() => setSoundPrefs({ on: !sound.on })}><span /></button>
      </div>
      <Link href="/admin/settings#s-notif" className="pa-row">
        <span className="pa-nm min-w-0 flex-1" style={{ fontSize: 15 }}>All notification settings</span>
        <Chev />
      </Link>
    </div>
  );
}

export function PhoneNotifications({ feed }: { feed: Feed }) {
  const [tab, setTab] = useState<"new" | "earlier">("new");
  const sorted = useMemo(() => [...feed.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [feed.items]);
  const fresh = sorted.filter((n) => n.readAt === null);
  const earlier = sorted.filter((n) => n.readAt !== null);
  const shown = tab === "new" ? fresh : earlier;
  const ready = feed.status === "ready" || feed.status === "empty";

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="pa-seg" role="group" aria-label="Show">
        <button type="button" aria-pressed={tab === "new"} onClick={() => setTab("new")}>{fresh.length ? `New ${fresh.length}` : "New"}</button>
        <button type="button" aria-pressed={tab === "earlier"} onClick={() => setTab("earlier")}>Earlier</button>
      </div>

      {feed.status === "loading" ? (
        <div className="pa-card" role="status" aria-label="Loading notifications">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-xl" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-1/2 rounded" /><span className="ap-shimmer mt-2 block h-3 w-2/3 rounded" /></span></div>)}</div>
      ) : !ready ? (
        <div className="pa-card">
          <p className="pa-empty">{feed.status === "restricted" ? "Notifications are not available to your account." : "We could not load your notifications. Check your connection and try again."}</p>
          {feed.status === "restricted" ? null : <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={feed.retry}>Try again</button></div>}
        </div>
      ) : (
        <>
          {tab === "new" && fresh.length > 0 ? (
            <div className="-mb-1 flex justify-end"><button type="button" className="pa-link-btn" style={{ alignSelf: "auto" }} onClick={feed.markAll}>Mark all as read</button></div>
          ) : null}
          <div className="pa-card">
            {shown.length === 0 ? (
              tab === "new" ? (
                <div className="flex items-center justify-between gap-3 pr-3.5"><p className="pa-empty">You&apos;re all caught up.</p>{earlier.length ? <button type="button" className="pa-link-btn" style={{ alignSelf: "auto" }} onClick={() => setTab("earlier")}>See earlier</button> : null}</div>
              ) : <p className="pa-empty">Nothing earlier yet.</p>
            ) : shown.map((n) => <Row key={n.id} n={n} onOpen={() => feed.open(n)} />)}
          </div>
          {tab === "earlier" && feed.more?.has ? <div className="pa-more"><button type="button" className="pa-gbtn" disabled={feed.more.loading} onClick={feed.more.load}>{feed.more.loading ? "Loading…" : "Show more"}</button></div> : null}
        </>
      )}

      <SoundCard />
    </div>
  );
}
