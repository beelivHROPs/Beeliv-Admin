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
import { useLiveNotifications } from "@/lib/notifications/live";
import { AlertSettingsCard } from "@/components/shared/notifications/NotificationDesk";
import { setSoundPrefs, useSoundPrefs } from "@/lib/admin/sound";

/** Prototype DK_N_hr / DK_N_ops right column: only real, saved settings (Sound is this device's sound switch). */
function AdminAlerts() {
  const sound = useSoundPrefs();
  return (
    <AlertSettingsCard
      rows={[{ key: "sound", label: "Sound", on: sound.on, onChange: (on) => setSoundPrefs({ on }) }]}
      note="Important updates always reach you. Choose the rest in Settings."
      settingsHref="/admin/settings#s-notif"
      settingsLabel="All notification settings"
    />
  );
}

export function NotificationsBody() {
  return useAuthLive() ? <LiveNotificationsBody /> : <SampleNotificationsBody />;
}

/** Live: the signed-in HR / Ops user's own notifications (docs/contracts/notifications.sql). */
function LiveNotificationsBody() {
  const live = useLiveNotifications("admin");
  return (
    <div>
      <div className={live.status === "ready" ? "w-full min-[1000px]:hidden" : "w-full"}>
        <PageHeading title="Notifications" />
      </div>
      {live.status === "loading" ? (
        <div className="w-full">
          <NotificationSkeleton />
        </div>
      ) : live.status === "error" || live.status === "restricted" ? (
        <div className="w-full">
          <NotificationError onRetry={live.retry} restricted={live.status === "restricted"} />
        </div>
      ) : (
        <NotificationList
          wide
          tiles
          aside={<AdminAlerts />}
          items={live.items}
          emptyText="New notifications will appear here as things happen."
          onOpen={(n) => {
            if (n.readAt === null) void live.markRead(n.id);
          }}
          onMarkAllRead={() => void live.markAllRead().catch(() => undefined)}
          hasMore={live.hasMore}
          loadingMore={live.loadingMore}
          onLoadMore={() => void live.loadMore()}
        />
      )}
    </div>
  );
}

/** Localhost / prototype: the sample feed. */
function SampleNotificationsBody() {
  const live = false;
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
      <div className={status === "ready" ? "w-full min-[1000px]:hidden" : "w-full"}>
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
          aside={<AdminAlerts />}
          items={items}
          emptyText="New notifications will appear here as things happen."
          onOpen={(n) => setSeen((s) => new Set(s).add(n.id))}
          onMarkAllRead={() => setAllRead(true)}
        />
      )}
    </div>
  );
}
