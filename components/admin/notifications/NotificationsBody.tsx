"use client";

/**
 * /admin/notifications: the full list behind the bell, drawn with the shared notification set
 * (components/shared/notifications), the same design every Beeliv app uses. Every notification points
 * to its record; there is no delete in Admin. Opening one, or "Mark all read", marks it read. Read
 * state is kept here until the backend persists it.
 */
import { useMemo, useState } from "react";
import { PageHeading } from "@/components/applicant/primitives";
import { NotificationList } from "@/components/shared/notifications/NotificationList";
import { NotificationError, NotificationSkeleton } from "@/components/shared/notifications/NotificationStates";
import { useNotifications } from "@/lib/admin/hooks";
import { fromAdmin } from "@/lib/notifications/adapters";
import { useAuthLive } from "@/lib/ui/auth-live";

export function NotificationsBody() {
  // Live (server-decided): there is no real notification source yet, so the list is the approved empty state.
  // The sample feed is never shown, and its loading/error states are skipped too.
  const live = useAuthLive();
  const sample = useNotifications();
  const { data, retry } = sample;
  const status = live ? "ready" : sample.status;
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [allRead, setAllRead] = useState(false);

  const items = useMemo(
    () =>
      (live ? [] : (data ?? [])).map((n) => {
        const s = fromAdmin(n);
        return s.readAt || !(allRead || seen.has(n.id)) ? s : { ...s, readAt: s.createdAt };
      }),
    [live, data, seen, allRead],
  );

  return (
    <div>
      <div className="w-full">
        <PageHeading title="Notifications" />
      </div>
      {status === "loading" ? (
        <div className="w-full">
          <NotificationSkeleton />
        </div>
      ) : status === "error" || status === "restricted" ? (
        <div className="w-full">
          <NotificationError onRetry={retry} restricted={status === "restricted"} />
        </div>
      ) : (
        <NotificationList
          wide
          tiles
          items={items}
          emptyText="New notifications will appear here as things happen."
          onOpen={(n) => setSeen((s) => new Set(s).add(n.id))}
          onMarkAllRead={() => setAllRead(true)}
        />
      )}
    </div>
  );
}
