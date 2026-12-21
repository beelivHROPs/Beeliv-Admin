"use client";

/**
 * Scheduling (HR authoring): week roster per client / outlet. HR creates and
 * edits shifts, copies last week, publishes and unpublishes the week. Staff
 * (and the Client, read-only) see ONLY published shifts, so unpublished work
 * is clearly marked (Draft / Changed / Removing) with a week-level count.
 * Every schedule and shift shows who created it and who last edited it; the
 * week shows who published it. Who may create and publish schedules is not in
 * the spec (24.6 only has the Client viewing) and needs Beeliv confirmation:
 * the adapter's canCreateSchedule / canPublishSchedule flags decide which
 * controls show, and the prototype switch previews HR Officer vs HR Manager.
 * The Staff app has no swap or cover-request screen, so none is built here.
 * Reused: FilterTabs not needed; FilterSelect, StatusChip, confirmAction,
 * NoticeBanner (interviews), Disc, EmptyState, ErrorPanel, AdminAvatar.
 */
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { QUIET_ICON_BTN } from "@/components/admin/standard/MoreMenu";
import { NoticeBanner, type Notice } from "@/components/admin/interviews/ui";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { Calendar, ChevronLeft, ChevronRight, Plus, Repeat } from "@/components/applicant/icons";
import { PageHeading } from "@/components/applicant/primitives";
import { FilterSelect } from "@/components/client/records-filters";
import { addDays, dayMonth, parseDate, startOfWeek, todayISO } from "@/lib/client/format";
import { copyLastWeek, publishWeek, removeShift, unpublishWeek, useSchedule } from "@/lib/admin/workforce/hooks";
import type { SchedulePage, ShiftRow, WeekRoster } from "@/lib/admin/workforce/types";
import { HistoryList, range, stamp } from "./parts";
import { EmptyCard, FailurePanel, ListSkeleton } from "./states";
import { ShiftSheet } from "./ShiftSheet";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { PhoneScheduling } from "./PhoneScheduling";
import { PaSkeleton } from "@/components/admin/phone/PaSkeleton";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { RosterGrid } from "./RosterGrid";

/** `?outlet=<id>&week=<YYYY-MM-DD>` preselects an outlet and week (link from a staff profile). Anything else is ignored. */
function initialQuery(params: URLSearchParams | null) {
  const outlet = params?.get("outlet") ?? "";
  const week = params?.get("week") ?? "";
  return { outletId: /^[0-9a-z-]{1,64}$/i.test(outlet) ? outlet : "", weekStart: startOfWeek(/^\d{4}-\d{2}-\d{2}$/.test(week) ? week : todayISO()) };
}

export function SchedulingView() {
  const params = useSearchParams();
  const [query, setQuery] = useState(() => initialQuery(params));
  const live = useSchedule(query);
  const [shown, setShown] = useState<SchedulePage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sheet, setSheet] = useState<{ shift: ShiftRow | null; date: string; staffId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const phone = useIsPhone();

  if (live.status === "error" || live.status === "restricted") return <FailurePanel status={live.status} title="Scheduling" what="Scheduling" retry={live.retry} />;
  if (!page) return phone ? <PaSkeleton label="Loading schedule" /> : <ListSkeleton title="Scheduling" rows={3} />;
  if (page.workspaceEmpty || !page.roster) {
    return (
      <>
        <PageHeading title="Scheduling" />
        <EmptyCard icon={Calendar} title="No outlets to schedule yet" description="Once you are assigned clients and outlets, you can build and publish their weekly rosters here." />
      </>
    );
  }
  const roster: WeekRoster = page.roster;
  const setRoster = (r: WeekRoster) => live.setData({ ...page, roster: r });
  const weekEnd = addDays(roster.weekStart, 6);
  const refreshing = live.status === "loading";
  const outletOptions = page.facets.outlets.filter((o) => o.clientId === page.facets.outlets.find((x) => x.id === roster.outletId)?.clientId);
  const clientId = page.facets.outlets.find((o) => o.id === roster.outletId)?.clientId ?? "";

  async function run(work: () => Promise<WeekRoster>, ok: string, fail: string) {
    setBusy(true);
    try {
      setRoster(await work());
      setNotice({ kind: "ok", text: ok });
    } catch {
      setNotice({ kind: "error", text: fail });
    } finally {
      setBusy(false);
    }
  }

  async function onPublish() {
    const n = roster.unpublishedCount;
    const ok = await confirmAction({
      tone: "neutral",
      title: `Publish the week of ${dayMonth(roster.weekStart)} for ${roster.outlet}?`,
      description: "Staff and the Client can see the shifts once this is published.",
      points: [`${n} unpublished ${n === 1 ? "change becomes" : "changes become"} visible.`, "Shifts marked Removing are taken off the roster.", "Your name and the time are written to the week's history."],
      confirmLabel: "Publish week",
    });
    if (ok) await run(() => publishWeek(roster.outletId, roster.weekStart), "The week was published. Staff can now see it.", "We could not publish the week. Nothing was changed. Please try again.");
  }

  async function onUnpublish() {
    const ok = await confirmAction({
      tone: "caution",
      title: `Unpublish the week of ${dayMonth(roster.weekStart)}?`,
      description: "Staff and the Client no longer see this week.",
      points: ["Every shift goes back to a draft you can edit.", "You can publish it again at any time.", "Your name and the time are written to the week's history."],
      confirmLabel: "Unpublish week",
    });
    if (ok) await run(() => unpublishWeek(roster.outletId, roster.weekStart), "The week was unpublished. Staff no longer see it.", "We could not unpublish the week. Nothing was changed. Please try again.");
  }

  async function onCopy() {
    const ok = await confirmAction({
      tone: "neutral",
      title: "Copy last week's shifts into this week?",
      description: "Last week's shifts are added here as drafts, a week later.",
      points: ["Nothing is overwritten: a person who already has a shift that day keeps it.", "Copied shifts stay hidden from staff until you publish."],
      confirmLabel: "Copy last week",
    });
    if (ok) await run(() => copyLastWeek(roster.outletId, roster.weekStart), "Last week's shifts were copied as drafts.", "We could not copy last week. Nothing was changed. Please try again.");
  }

  async function onRemove(s: ShiftRow) {
    const wasPublished = s.state !== "draft";
    const ok = await confirmAction({
      tone: "danger",
      title: `Remove ${s.staff.name}'s shift?`,
      description: `${dayMonth(s.date)}, ${range(s.start, s.end)}.`,
      points: wasPublished ? ["Staff still see it until you publish the week.", "It is then taken off the roster."] : ["This draft has not been published, so it is deleted."],
      confirmLabel: "Remove shift",
      cancelLabel: "Keep shift",
    });
    if (ok) await run(() => removeShift(roster.outletId, s.id), "The shift was removed.", "We could not remove the shift. Nothing was changed. Please try again.");
  }

  const showPublish = roster.canPublishSchedule && roster.unpublishedCount > 0;
  // Live: unpublishing is not connected yet (lib/admin/workforce/live.ts), so the button is hidden rather than always failing.
  const canUnpublish = teamAccessMode() !== "live" && roster.canPublishSchedule && roster.published;
  const days = Array.from({ length: 7 }, (_, i) => addDays(roster.weekStart, i));
  const today = todayISO();

  const statusLine = roster.unpublishedCount > 0
    ? { dot: "bg-amber-500", text: `${roster.unpublishedCount} ${roster.unpublishedCount === 1 ? "change is" : "changes are"} not published yet. Staff cannot see ${roster.unpublishedCount === 1 ? "it" : "them"} until you publish.` }
    : roster.published
      ? { dot: "bg-emerald-500", text: "Published. Staff and the Client can see this week." }
      : { dot: "bg-(--ap-faint)", text: "Nothing to publish yet." };

  return (
    <div>
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
      {phone && sheet ? null : (
      <div className="min-[768px]:hidden">
      <PhoneScheduling
        roster={roster}
        facets={page.facets}
        busy={busy}
        refreshing={refreshing}
        onWeek={(dir) => setQuery((q) => ({ ...q, weekStart: addDays(q.weekStart, 7 * dir) }))}
        onClient={(v) => setQuery((q) => ({ ...q, outletId: page.facets.outlets.find((o) => o.clientId === v)?.id ?? q.outletId }))}
        onOutlet={(v) => setQuery((q) => ({ ...q, outletId: v }))}
        onAdd={(d) => setSheet({ shift: null, date: d })}
        onEdit={(s) => setSheet({ shift: s, date: s.date })}
        onRemove={(s) => void onRemove(s)}
        onPublish={() => void onPublish()}
        onUnpublish={canUnpublish ? () => void onUnpublish() : undefined}
        onCopy={() => void onCopy()}
      />
      </div>
      )}
      <div className="max-[767px]:hidden">
      <PageHeading
        title="Scheduling"
        right={
          <div className="flex flex-wrap items-center gap-2">
            {roster.canCreateSchedule && roster.canCopyLastWeek ? (
              <button type="button" disabled={busy} onClick={() => void onCopy()} className="ap-btn ap-btn-s h-11">
                Copy last week
              </button>
            ) : null}
            {showPublish ? (
              <button type="button" disabled={busy} onClick={() => void onPublish()} className="ap-btn ap-btn-p h-11 text-white!">
                Publish {roster.unpublishedCount} {roster.unpublishedCount === 1 ? "change" : "changes"}
              </button>
            ) : roster.canCreateSchedule ? (
              <button type="button" disabled={busy} onClick={() => setSheet({ shift: null, date: today >= roster.weekStart && today <= weekEnd ? today : roster.weekStart })} className="ap-btn ap-btn-p h-11 text-white!">
                <Plus className="size-4" aria-hidden="true" /> Add shift
              </button>
            ) : null}
            {canUnpublish ? (
              <MoreMenu disabled={busy} items={[{ label: "Unpublish this week", icon: Calendar, onSelect: () => void onUnpublish() }]}>
                <p className="text-[13px] leading-relaxed text-(--ap-muted)">Staff and the Client see only published shifts.</p>
              </MoreMenu>
            ) : null}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-[230px]">
          <FilterSelect
            label="Client"
            value={clientId}
            onChange={(v) => setQuery((q) => ({ ...q, outletId: page.facets.outlets.find((o) => o.clientId === v)?.id ?? q.outletId }))}
            options={page.facets.clients.map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>
        <div className="w-[200px]">
          <FilterSelect label="Outlet" value={roster.outletId} onChange={(v) => setQuery((q) => ({ ...q, outletId: v }))} options={outletOptions.map((o) => ({ value: o.id, label: o.name }))} />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" aria-label="Previous week" className="ap-btn ap-btn-s size-10 min-w-10 rounded-full p-0" onClick={() => setQuery((q) => ({ ...q, weekStart: addDays(q.weekStart, -7) }))}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <p className="min-w-[150px] text-center text-[16px] font-bold whitespace-nowrap text-(--ap-ink)" aria-live="polite">
            {dayMonth(roster.weekStart)} - {dayMonth(weekEnd)} {parseDate(weekEnd).getFullYear()}
          </p>
          <button type="button" aria-label="Next week" className="ap-btn ap-btn-s size-10 min-w-10 rounded-full p-0" onClick={() => setQuery((q) => ({ ...q, weekStart: addDays(q.weekStart, 7) }))}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className="ap-btn ap-btn-s h-10 shrink-0" onClick={() => setQuery((q) => ({ ...q, weekStart: startOfWeek(todayISO()) }))}>
            This week
          </button>
        </div>
      </div>

      <div className={`transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
        {roster.shifts.length === 0 && roster.staff.length === 0 ? (
          <EmptyCard icon={Calendar} title="No shifts this week" description="No staff are assigned to this outlet yet." />
        ) : (
          <RosterGrid
            roster={roster}
            days={days}
            today={today}
            busy={busy}
            onAdd={(d, staffId) => setSheet({ shift: null, date: d, staffId })}
            onEdit={(s) => setSheet({ shift: s, date: s.date })}
            onRemove={(s) => void onRemove(s)}
          />
        )}
      </div>

      <p className="mt-3 px-1 text-[13px] leading-snug text-(--ap-muted)">
        {statusLine.text} Last edited by {roster.lastEditedBy}, {stamp(roster.lastEditedAt)}.
        {roster.lastPublishedAt ? ` Published by ${roster.lastPublishedBy}, ${stamp(roster.lastPublishedAt)}.` : ""}
      </p>

      <details className="mt-5 rounded-2xl border border-(--ap-line-2) px-4 py-3">
        <summary className="cursor-pointer list-none text-[14px] font-semibold text-(--ap-muted) hover:text-(--ap-ink) [&::-webkit-details-marker]:hidden">
          Activity history <span className="font-normal text-(--ap-faint)">({roster.history.length})</span>
        </summary>
        <div className="mt-3">
          <HistoryList history={roster.history} empty="Nothing has happened to this week yet." />
        </div>
      </details>
      </div>

      {sheet ? (
        <ShiftSheet
          asPage={!!phone}
          roster={roster}
          shift={sheet.shift}
          defaultDate={sheet.date}
          defaultStaffId={sheet.staffId}
          onClose={() => setSheet(null)}
          onSaved={(r, text) => {
            setRoster(r);
            setSheet(null);
            setNotice({ kind: "ok", text });
          }}
          onFailed={(text) => {
            setSheet(null);
            setNotice({ kind: "error", text });
          }}
        />
      ) : null}
    </div>
  );
}

/** One quiet "..." button: secondary actions, the audit lines, the rule note and the prototype switch live here. */
function MoreMenu({ items, disabled, children }: { items: { label: string; icon: typeof Repeat; onSelect: () => void }[]; disabled: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent | TouchEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("touchstart", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("touchstart", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={wrap} className="relative">
      <button type="button" aria-label="More: schedule details and actions" aria-haspopup="true" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((v) => !v)} className={QUIET_ICON_BTN}>
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open ? (
        <div id={id} className="ap-pop-in absolute top-[calc(100%+6px)] right-0 z-40 w-[min(340px,calc(100vw-32px))] rounded-2xl border border-(--ap-line) bg-(--ap-surface) p-2 shadow-(--ap-shadow)">
          {items.length > 0 ? (
            <div role="menu" aria-label="Week actions" className="mb-2 border-b border-(--ap-line-2) pb-2">
              {items.map((it) => (
                <button
                  key={it.label}
                  type="button"
                  role="menuitem"
                  disabled={disabled}
                  onClick={() => {
                    setOpen(false);
                    it.onSelect();
                  }}
                  className="flex h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px] font-semibold text-(--ap-ink-2) hover:bg-(--ap-line-2) disabled:opacity-50"
                >
                  <it.icon className="size-4 text-(--ap-muted)" aria-hidden="true" />
                  {it.label}
                </button>
              ))}
            </div>
          ) : null}
          <div className="px-3 pt-1 pb-2">{children}</div>
        </div>
      ) : null}
    </div>
  );
}


