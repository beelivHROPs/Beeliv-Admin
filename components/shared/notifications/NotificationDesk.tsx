"use client";

/**
 * Desktop notifications page (prototype DK_N_*: Staff, Applicant, Admin HR, Admin Ops, Client), shown from 1000px.
 * Title with All / Unread and "Mark all as read" on one line; ONE card with the day groups (Today, Yesterday,
 * Earlier); each row = icon tile, title, one line of detail, one outlined action pill, time and an unread dot;
 * unread rows carry the app's soft tint. An optional right column (the app's Alert settings card).
 * Colours are each app's own tokens, so HR wine, Ops teal, Client plum and Talent violet all follow.
 * Phones and small tablets keep the card list (NotificationList) until the phone pass.
 */
import Link from "next/link";
import { createElement, useState, type ReactNode } from "react";
import { ChevronRight, Trash2 } from "@/components/applicant/icons";
import type { SharedNotification } from "@/lib/notifications/types";
import { NotificationEmpty } from "./NotificationStates";
import { defaultActionLabel, iconFor, relativeTime } from "./meta";

/** Each app's solid brand fill (same chain as the card pills). */
export const NOTIF_FILL = "var(--notif-toggle, var(--staff-fill, var(--client-fill, var(--admin-fill, var(--ap-violet)))))";
const STEP = 20;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
function groupOf(iso: string): "Today" | "Yesterday" | "Earlier" {
  const days = Math.round((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : "Earlier";
}
function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
}

export function NotificationDesk({
  items,
  onOpen,
  onDelete,
  onMarkAllRead,
  actionLabelFor,
  timeLabelFor,
  emptyText,
  aside,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: {
  items: SharedNotification[];
  onOpen: (n: SharedNotification) => void;
  onDelete?: (n: SharedNotification) => void;
  onMarkAllRead: () => void;
  actionLabelFor?: (n: SharedNotification) => string | undefined;
  timeLabelFor?: (n: SharedNotification) => string | undefined;
  emptyText?: string;
  /** Right column, e.g. <AlertSettingsCard>. */
  aside?: ReactNode;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [shown, setShown] = useState(STEP);
  const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unread = sorted.filter((n) => n.readAt === null);
  const list = filter === "unread" ? unread : sorted;
  const visible = list.slice(0, shown);
  const groups = (["Today", "Yesterday", "Earlier"] as const).filter((g) => visible.some((n) => groupOf(n.createdAt) === g));

  const pill = (on: boolean) =>
    `inline-flex h-10 items-center justify-center rounded-full px-4 text-[14px] font-bold tabular-nums focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none ${
      on ? "text-white" : "bg-(--ap-surface,#fff) text-(--ap-ink) shadow-[inset_0_0_0_1px_var(--ap-line)] hover:shadow-[inset_0_0_0_1px_var(--ap-ink-2)]"
    }`;

  return (
    <div className="w-full pt-3 pb-4">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-[32px] leading-tight font-bold text-(--ap-ink)">Notifications</h1>
        {sorted.length > 0 ? (
          <div className="flex items-center gap-2.5">
            <div role="group" aria-label="Filter notifications" className="flex items-center gap-2">
              <button type="button" aria-pressed={filter === "all"} onClick={() => { setFilter("all"); setShown(STEP); }} className={pill(filter === "all")} style={filter === "all" ? { backgroundColor: NOTIF_FILL } : undefined}>
                All
              </button>
              <button type="button" aria-pressed={filter === "unread"} onClick={() => { setFilter("unread"); setShown(STEP); }} className={pill(filter === "unread")} style={filter === "unread" ? { backgroundColor: NOTIF_FILL } : undefined}>
                Unread {unread.length}
              </button>
            </div>
            {unread.length > 0 ? (
              <button type="button" onClick={onMarkAllRead} className="ml-2 min-h-10 text-[14px] font-bold text-(--ap-violet) hover:underline focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none">
                Mark all as read
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={aside ? "grid grid-cols-[minmax(0,1fr)_320px] items-start gap-6" : ""}>
        {list.length === 0 ? (
          <NotificationEmpty glass unreadView={filter === "unread"} text={emptyText} onShowAll={sorted.length > 0 ? () => setFilter("all") : undefined} />
        ) : (
          <div className="overflow-hidden rounded-[22px] border border-(--ap-line) bg-(--ap-surface,#fff)">
            {groups.map((g, gi) => (
              <section key={g} aria-labelledby={`dnotif-${g}`} className={gi > 0 ? "border-t border-(--ap-line)" : ""}>
                <h2 id={`dnotif-${g}`} className="px-6 pt-5 pb-2.5 text-[11px] font-bold tracking-[.12em] text-(--ap-ink-2) uppercase">
                  {g}
                </h2>
                <ul className="m-0 list-none p-0">
                  {visible
                    .filter((n) => groupOf(n.createdAt) === g)
                    .map((n) => (
                      <DeskRow
                        key={n.id}
                        n={n}
                        label={actionLabelFor?.(n) ?? defaultActionLabel(n.kind)}
                        time={timeLabelFor?.(n) ?? (g === "Today" || g === "Yesterday" ? clock(n.createdAt) : relativeTime(n.createdAt))}
                        onOpen={() => onOpen(n)}
                        onDelete={onDelete ? () => onDelete(n) : undefined}
                      />
                    ))}
                </ul>
              </section>
            ))}
            {list.length > shown || (hasMore && onLoadMore && filter === "all") ? (
              <div className="flex justify-center border-t border-(--ap-line) p-4">
                <button
                  type="button"
                  disabled={loadingMore}
                  aria-busy={loadingMore}
                  onClick={() => {
                    setShown((s) => s + STEP);
                    if (list.length <= shown) onLoadMore?.();
                  }}
                  className="inline-flex min-h-10 items-center rounded-full px-5 text-[14px] font-bold text-(--ap-ink) shadow-[inset_0_0_0_1.5px_var(--ap-line)] disabled:opacity-60"
                >
                  {list.length > shown ? `Show more (${list.length - shown})` : "Show more"}
                </button>
              </div>
            ) : null}
          </div>
        )}
        {aside ? <aside className="sticky top-24">{aside}</aside> : null}
      </div>
    </div>
  );
}

function DeskRow({ n, label, time, onOpen, onDelete }: { n: SharedNotification; label: string; time: string; onOpen: () => void; onDelete?: () => void }) {
  const unread = n.readAt === null;
  return (
    <li className={`group flex items-start gap-4 border-t border-(--ap-line) px-6 py-5 first:border-t-0 ${unread ? "bg-[color-mix(in_srgb,var(--ap-violet)_9%,var(--ap-surface,#fff))]" : ""}`}>
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-(--ap-violet) ${unread ? "bg-(--ap-surface,#fff)" : "bg-[color-mix(in_srgb,var(--ap-violet)_10%,var(--ap-surface,#fff))]"}`}>
        {createElement(iconFor(n.kind), { className: "size-5", "aria-hidden": true })}
      </span>
      <div className="min-w-0 flex-1 leading-snug">
        <b className="block text-[16px] text-(--ap-ink) wrap-anywhere">
          {n.title}
          {unread ? <span className="sr-only"> (unread)</span> : null}
        </b>
        {n.body ? <span className="mt-0.5 block text-[14px] text-(--ap-ink-2) wrap-anywhere">{n.body}</span> : null}
        {n.href ? (
          <Link
            href={n.href}
            onClick={onOpen}
            className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-(--ap-surface,#fff) px-4 text-[14px] font-bold text-(--ap-ink) shadow-[inset_0_0_0_1px_var(--ap-line)] hover:shadow-[inset_0_0_0_1px_var(--ap-violet)] focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none"
          >
            {label} <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-3 pt-0.5">
        <time dateTime={n.createdAt} className="text-[13px] text-(--ap-ink-2)" suppressHydrationWarning>
          {time}
        </time>
        <span className={`size-2 rounded-full ${unread ? "bg-(--ap-violet)" : "bg-transparent"}`} aria-hidden="true" />
        {onDelete ? (
          <button type="button" aria-label={`Delete: ${n.title}`} onClick={onDelete} className="-my-2 flex size-9 items-center justify-center rounded-full text-(--ap-ink-2) opacity-0 group-hover:opacity-100 hover:bg-black/5 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none">
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </li>
  );
}

/** One switch row in the Alert settings card. Only real, saved settings go here. */
export type AlertSetting = { key: string; label: string; on: boolean; onChange: (next: boolean) => void; hint?: string };

/** Right-column "Alert settings" card (prototype). `settingsHref` links to the full Settings section. */
export function AlertSettingsCard({ rows, note, settingsHref, settingsLabel = "More notification settings" }: { rows: AlertSetting[]; note?: string; settingsHref?: string; settingsLabel?: string }) {
  return (
    <section aria-labelledby="alert-settings" className="rounded-[22px] border border-(--ap-line) bg-(--ap-surface,#fff) p-6">
      <h2 id="alert-settings" className="text-[18px] font-bold text-(--ap-ink)">Alert settings</h2>
      {rows.length > 0 ? (
        <ul className="mt-3 list-none p-0">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3 border-t border-(--ap-line) py-3">
              <span className="min-w-0 leading-snug">
                <span className="block text-[14px] text-(--ap-ink)">{r.label}</span>
                {r.hint ? <span className="block text-[12px] text-(--ap-ink-2)">{r.hint}</span> : null}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={r.on}
                aria-label={r.label}
                onClick={() => r.onChange(!r.on)}
                style={r.on ? { backgroundColor: NOTIF_FILL } : undefined}
                className={`relative h-6 w-10 shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:ring-offset-2 focus-visible:outline-none ${r.on ? "" : "bg-(--ap-line)"}`}
              >
                <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${r.on ? "left-[18px]" : "left-0.5"}`} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {note ? <p className={`text-[13px] leading-relaxed text-(--ap-ink-2) ${rows.length > 0 ? "mt-3" : "mt-2"}`}>{note}</p> : null}
      {settingsHref ? (
        <Link href={settingsHref} className="mt-4 inline-flex min-h-10 items-center gap-1 text-[14px] font-bold text-(--ap-violet) hover:underline">
          {settingsLabel} <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      ) : null}
    </section>
  );
}
