"use client";

/**
 * Applicants list (HR, spec 14 / 28.2). One focused row per application:
 * applicant, role + client/outlet, applied, stage, recruiter, next action.
 * Layout reflows by the CONTAINER's width (the sidebar eats viewport width), not
 * the viewport: a real table when there is room, stacked cards otherwise, so
 * nothing is squeezed or clipped from 360px phones to 2560px monitors (the
 * shell caps content width).
 */
import { useIsPhone } from "@/components/applicant/motion";
import Link from "next/link";
import { useRef, useState } from "react";
import { Users } from "@/components/applicant/icons";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { BODY_ROW, CARD_ITEM, CARD_LIST, EMPTY_CARD, ListSkeleton, TABLE_CARD, TH, useBatch, PhoneScopeSlot, useDeskScope, ActiveChips, activeFilterChips, NoResults, type ActiveChip, type FilterDef } from "@/components/admin/listKit";
import { DeskPills, FilterField, FilterSection, FiltersButton } from "@/components/admin/standard";
import { SearchBar } from "@/components/shared/search/SearchCard";
import { ShowMore } from "@/components/admin/ShowMore";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { formatDateTime } from "@/lib/admin/sort";
import { applicantHref } from "@/lib/admin/links";
import { resolveStageParam, STAGE_TABS } from "@/lib/admin/applicants/filters";import { useApplicantWrites, useApplicantsList } from "@/lib/admin/applicants/hooks";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { RowMenu } from "@/components/admin/overview/RowMenu";
import { APPLICANT_SORTS, type ApplicantRow, type ApplicantsPage, type ApplicantsQuery } from "@/lib/admin/applicants/types";
import { InitialsAvatar, StageMark } from "./parts";
import { X } from "@/components/applicant/icons";
import { NoteSheet } from "./NoteSheet";
import { useMatches, type Match } from "./Match";
import { bulkSheet, fits, useBulk, type BulkKind } from "./Bulk";
import { useUrlParams } from "./url";

const ANY = "__any";
const withAny = (label: string, opts: { value: string; label: string }[]) => [{ value: ANY, label }, ...opts];

export function ApplicantsList() {
  const url = useUrlParams();
  const deskScope = useDeskScope();
  const phone = useIsPhone();
  const resolved = resolveStageParam(url.get("stage"));
  const sort = APPLICANT_SORTS.some((o) => o.value === url.get("sort")) ? url.get("sort") : "newest";
  const resetKey = [url.get("q"), url.get("stage"), url.get("at"), url.get("vacancy"), url.get("client"), url.get("recruiter"), sort].join("|");
  const batch = useBatch(resetKey);
  const query: ApplicantsQuery = {
    search: url.get("q"),
    tab: resolved.tab,
    stage: url.get("at") || resolved.stage,
    vacancyId: url.get("vacancy"),
    clientId: url.get("client"),
    recruiterId: url.get("recruiter"),
    sort,
    page: 1,
    pageSize: batch.limit,
  };

  const live = useApplicantsList(query);
  const writes = useApplicantWrites();
  const bulk = useBulk(live.retry);
  const [noteFor, setNoteFor] = useState<Exclude<BulkKind, "shortlist"> | null>(null);
  // Keep showing the previous results while a new filter loads (no skeleton flash).
  const [shown, setShown] = useState<ApplicantsPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;
  const matchFor = useMatches(page?.rows);

  const [searchText, setSearchText] = useState(query.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearch = (v: string) => {
    setSearchText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => url.set({ q: v.trim() || undefined }), 250);
  };
  const setFilter = (key: string, v: string) => url.set({ [key]: v === ANY || v === "" ? undefined : v });
  const clearAll = () => {
    setSearchText("");
    url.set({ q: undefined, stage: undefined, at: undefined, vacancy: undefined, client: undefined, recruiter: undefined });
  };

  const clearFilters = () => url.set({ stage: undefined, at: undefined, vacancy: undefined, client: undefined, recruiter: undefined });
  const filterDefs: FilterDef[] = [
    { key: "vacancy", control: "select", label: "Vacancy", value: query.vacancyId || ANY, onChange: (v) => setFilter("vacancy", v), options: withAny("All vacancies", (page?.facets.vacancies ?? []).map((o) => ({ value: o.id, label: o.name }))) },
    { key: "client", control: "select", label: "Client", value: query.clientId || ANY, onChange: (v) => setFilter("client", v), options: withAny("All clients", (page?.facets.clients ?? []).map((o) => ({ value: o.id, label: o.name }))) },
    { key: "recruiter", control: "select", label: "Recruiter", value: query.recruiterId || ANY, onChange: (v) => setFilter("recruiter", v), options: withAny("All recruiters", [...(page?.facets.recruiters ?? []).map((o) => ({ value: o.id, label: o.name })), { value: "none", label: "Unassigned" }]) },
  ];
  const stageDef: FilterDef = { key: "stage", label: "Stage", value: query.tab, onChange: (v) => url.set({ stage: v === "all" ? undefined : v }), options: STAGE_TABS.map((t) => ({ value: t.key, label: `${t.label}${page ? ` ${page.tabCounts[t.key]}` : ""}` })), control: "chips" };
  const sortDef: FilterDef = { key: "sort", label: "Sort", value: sort, onChange: (v) => url.set({ sort: v === "newest" ? undefined : v }), options: APPLICANT_SORTS, control: "select" };
  const appliedChips: ActiveChip[] = [
    ...(query.tab !== "all" ? [{ key: "__tab", label: "Stage", text: STAGE_TABS.find((t) => t.key === query.tab)?.label ?? query.tab, onRemove: () => url.set({ stage: undefined }) }] : []),
    ...activeFilterChips(filterDefs),
  ];
  const filtersActive = !!(query.search || query.stage || query.vacancyId || query.clientId || query.recruiterId);
  const anyNarrowing = filtersActive || query.tab !== "all";

  if (live.status === "error" || live.status === "restricted") {
    return (
      <>
        <PageHeading title="Applicants" />
        <ErrorPanel title={live.status === "restricted" ? "Applicants are not available for this account" : "We could not load the applicants"} retry={live.retry} />
      </>
    );
  }
  if (!page) return <ListSkeleton title="Applicants" label="Loading applicants" />;

  if (page.workspaceEmpty) {
    return (
      <>
        <PageHeading title="Applicants" />
        <div className={EMPTY_CARD}>
          <EmptyState icon={Users} title="No applicants yet" description="Applications appear here as soon as people apply for a published vacancy." />
        </div>
      </>
    );
  }

  const refreshing = live.status === "loading";

  async function moveToPool(r: ApplicantRow) {
    await confirmAction({
      tone: "neutral",
      title: `Move ${r.name} to the Talent Pool?`,
      description: "They can be matched to future roles.",
      points: [`Source vacancy: ${r.vacancy}`, "The move is written to their activity history."],
      confirmLabel: "Move to Talent Pool",
      onConfirm: async () => {
        await writes.perform(r.id, { action: "talent-pool" });
        live.retry();
      },
    });
  }
  const menuFor = (r: ApplicantRow) => (
    <RowMenu
      label={`Actions for ${r.name}`}
      items={[{ label: "View applicant", href: applicantHref(r.id) }, ...(r.inTalentPool ? [] : [{ label: "Move to Talent Pool", onSelect: () => void moveToPool(r) }])]}
    />
  );

  return (
    <div>
      <PageHeading title="Applicants" />

      <section aria-label="Applicants" data-search-scope className="ap-card min-w-0 rounded-[20px] p-4.5 max-[767px]:rounded-none max-[767px]:border-0 max-[767px]:bg-transparent max-[767px]:p-0 max-[767px]:shadow-none min-[768px]:rounded-none min-[768px]:border-0 min-[768px]:bg-transparent min-[768px]:p-0 min-[768px]:shadow-none">
      {/* Phones: toolbar frame, then the list in its own frame (no big card around both). */}
      <div className="contents max-[767px]:mb-4 max-[767px]:block">
      <SearchBar
        inline={phone ? undefined : deskScope ?? (
        <DeskPills className="m-0! py-0!"
          label="Applicants by stage"
          pills={STAGE_TABS.map((t) => ({ key: t.key, label: t.label, count: page.tabCounts[t.key], active: query.tab === t.key, onClick: () => url.set({ stage: t.key === "all" ? undefined : t.key }) }))}
        />
      )}
        search={{ value: searchText, onChange: onSearch, label: "Search applicants", placeholder: "Search name or role" }}
        settleKey={appliedChips.map((c) => c.text).join("|")}
        filterSlot={
        <FiltersButton triggerLabel={phone ? undefined : "Filter"} triggerClassName={phone ? undefined : "ad-lbar-fbtn relative"} active={appliedChips.length} resultCount={page.total} onClear={clearFilters}>
          {({ sheet }) => (
            <>
              <FilterSection title="Stage">
                <FilterField f={stageDef} sheet={sheet} />
              </FilterSection>
              {filterDefs.map((f) => (
                <FilterSection key={f.key} title={f.label} inline>
                  <FilterField f={f} sheet={sheet} />
                </FilterSection>
              ))}
              <FilterSection title="Sort" inline>
                <FilterField f={sortDef} sheet={sheet} />
              </FilterSection>
            </>
          )}
        </FiltersButton>
        }
      />
      <PhoneScopeSlot />
      <ActiveChips chips={appliedChips} onClearAll={clearFilters} className="mb-6 max-[767px]:mb-0" />
      </div>
      <div className={`@container transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
        {page.total === 0 ? (
          anyNarrowing ? (
            <NoResults
              noun="applicants"
              filters={filterDefs}
              search={query.search}
              onClearSearch={() => {
                setSearchText("");
                url.set({ q: undefined });
              }}
              tab={query.tab !== "all" ? { label: "Stage", text: STAGE_TABS.find((t) => t.key === query.tab)?.label ?? query.tab, onRemove: () => url.set({ stage: undefined }) } : null}
              onClear={clearAll}
            />
          ) : (
            <div className="py-6">
              <EmptyState icon={Users} title="No applicants in this view" description="There are no applicants to show yet." />
            </div>
          )
        ) : (
          <>
            {bulk.notice ? (
              <div role={bulk.notice.ok ? "status" : "alert"} className="mb-3 flex items-center gap-3 rounded-xl border border-(--ap-line) bg-(--ap-surface) px-4 py-3">
                <p className="m-0 min-w-0 flex-1 text-[14px] font-semibold">{bulk.notice.text}</p>
                <button type="button" aria-label="Dismiss message" onClick={() => bulk.setNotice(null)} className="flex size-9 items-center justify-center rounded-full text-(--ap-muted) hover:bg-(--ap-surface-2)"><X className="size-4" aria-hidden="true" /></button>
              </div>
            ) : null}
            {bulk.selected.size > 0 ? (
              <BulkBar
                rows={page.rows.filter((r) => bulk.selected.has(r.id))}
                busy={bulk.busy}
                onShortlist={() => void bulk.run("shortlist", page.rows)}
                onNote={setNoteFor}
                onClear={bulk.clear}
              />
            ) : null}
            <ApplicantTable rows={page.rows} menuFor={menuFor} sel={bulk} matchFor={matchFor} />
            <ApplicantCards rows={page.rows} menuFor={menuFor} sel={bulk} />
          </>
        )}
      </div>

      {noteFor ? (
        <NoteSheet
          config={bulkSheet(noteFor, bulk.selected.size)}
          busy={bulk.busy}
          error={null}
          onCancel={() => setNoteFor(null)}
          onSubmit={(note) => void bulk.run(noteFor, page.rows, note).then(() => setNoteFor(null))}
        />
      ) : null}
      <ShowMore shown={page.rows.length} total={page.total} onMore={batch.more} onClear={filtersActive ? clearAll : null} />
      </section>
    </div>
  );
}

/* ---------- table (wide containers) ---------- */

const COLS = "grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,1.5fr)_40px]";

type Sel = { selected: Set<string>; toggle: (id: string) => void; pick: (id: string, ids: string[], shift: boolean) => void; setSelected: (s: Set<string>) => void };

/** onPick gets whether Shift was held (range select). */
function Tick({ on, label, onChange, onPick }: { on: boolean; label: string; onChange?: () => void; onPick?: (shift: boolean) => void }) {
  return <input type="checkbox" checked={on} onChange={onChange ?? (() => undefined)} onClick={onPick ? (e) => onPick(e.shiftKey) : undefined} aria-label={label} className="size-[18px] cursor-pointer accent-(--ap-violet)" />;
}

/** Shown while people are ticked: what to do with all of them at once. */
function BulkBar({ rows, busy, onShortlist, onNote, onClear }: { rows: ApplicantRow[]; busy: boolean; onShortlist: () => void; onNote: (k: Exclude<BulkKind, "shortlist">) => void; onClear: () => void }) {
  const n = (k: BulkKind) => rows.filter((r) => fits(k, r)).length;
  const btn = "ap-btn ap-btn-s ap-btn-sm whitespace-nowrap";
  return (
    <div role="toolbar" aria-label="Actions for the selected applicants" className="sticky top-[72px] z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-(--ap-line) bg-(--ap-surface) px-4 py-2.5 shadow-[0_8px_24px_-16px_rgba(28,18,40,.35)]">
      <span className="mr-auto flex items-baseline gap-3"><b className="text-[14px]">{rows.length} selected</b><span className="text-[12.5px] text-(--ap-muted) max-[1100px]:hidden">Shift + click to select a range · Esc to clear</span></span>
      <button type="button" disabled={busy || n("shortlist") === 0} onClick={onShortlist} className="ap-btn ap-btn-p ap-btn-sm whitespace-nowrap text-white!">{busy ? "Working..." : `Shortlist${n("shortlist") !== rows.length ? ` ${n("shortlist")}` : ""}`}</button>
      <button type="button" disabled={busy || n("hold") === 0} onClick={() => onNote("hold")} className={btn}>Put on hold</button>
      <button type="button" disabled={busy || n("reject") === 0} onClick={() => onNote("reject")} className={btn}>Reject</button>
      <button type="button" disabled={busy || n("talent-pool") === 0} onClick={() => onNote("talent-pool")} className={btn}>Move to Talent Pool</button>
      <button type="button" aria-label="Clear selection" title="Clear selection" disabled={busy} onClick={onClear} className="flex size-9 items-center justify-center rounded-full text-(--ap-muted) hover:bg-(--ap-surface-2)"><X className="size-4" aria-hidden="true" /></button>
    </div>
  );
}

const MATCH_TONE: Record<Match["tone"], string> = { ok: "bg-[#bdf2cf] text-[#075c2b]", wn: "bg-[#ffe07a] text-[#5c3d00]", mu: "bg-[#e4e0ea] text-[#3f3a48]" };
const MATCH_DOT: Record<Match["tone"], string> = { ok: "bg-[#16a34a]", wn: "bg-[#d97706]", mu: "bg-[#8a8494]" };
/** Good match badge under the stage while screening (see ./Match). */
function MatchMark({ m }: { m: Match | null }) {
  if (!m) return null;
  return (
    <span className="mt-1.5 flex items-center gap-2 whitespace-nowrap text-[12.5px] text-(--ap-muted)">
      <span className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-bold ${MATCH_TONE[m.tone]}`}><span className={`size-[7px] rounded-full ${MATCH_DOT[m.tone]}`} aria-hidden="true" />{m.text}</span>
      {m.detail}
    </span>
  );
}

function ApplicantTable({ rows, menuFor, sel, matchFor }: { rows: ApplicantRow[]; menuFor: (r: ApplicantRow) => React.ReactNode; sel: Sel; matchFor: (r: ApplicantRow) => Match | null }) {
  const all = rows.length > 0 && rows.every((r) => sel.selected.has(r.id));
  const ids = rows.map((r) => r.id);
  return (
    <div role="table" aria-label="Applicants" className={`${TABLE_CARD} ad-dtable hidden rounded-xl border border-(--ap-line) bg-(--ap-surface) @min-[820px]:block`}>
      <div role="row" className={`sticky top-[72px] z-10 grid ${COLS} items-end gap-x-4 rounded-t-xl border-b border-(--ap-line-2) bg-(--ap-surface) px-4 py-3 ${TH}`}>
        <span role="columnheader" className="flex items-center"><Tick on={all} label={all ? "Unselect all" : "Select all shown"} onChange={() => sel.setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))} /></span>
        <span role="columnheader">Applicant</span>
        <span role="columnheader">Role</span>
        <span role="columnheader">Stage</span>
        <span role="columnheader">Next action</span>
        <span role="columnheader" className="sr-only">
          Actions
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.id} role="row"
          // Ctrl/Cmd + click or Shift + click anywhere on the row selects instead of opening.
          onClickCapture={(e) => { if ((e.target as HTMLElement).closest("input,button,[role=menu]")) return; if (e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); e.stopPropagation(); sel.pick(r.id, ids, e.shiftKey); } }}
          className={`grid ${COLS} items-center gap-x-4 ${BODY_ROW} min-h-14 px-4 py-2.5 first:border-t-0 ${sel.selected.has(r.id) ? "bg-[color-mix(in_srgb,var(--ap-violet)_6%,var(--ap-surface))]" : ""}`}>
          <div role="cell" className="flex items-center"><Tick on={sel.selected.has(r.id)} label={`Select ${r.name}`} onPick={(shift) => sel.pick(r.id, ids, shift)} /></div>
          <div role="cell" className="flex min-w-0 items-center gap-3">
            <InitialsAvatar name={r.name} applicationId={r.id} size={36} />
            <div className="min-w-0 leading-tight">
              <Link href={applicantHref(r.id)} className="block text-[15px] font-bold [overflow-wrap:anywhere] text-(--ap-ink) hover:text-(--ap-violet)">
                {r.name}
              </Link>
              <span className="mt-0.5 block text-[13px] text-(--ap-muted)">Applied {new Date(r.appliedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </div>
          </div>
          <div role="cell" className="min-w-0 leading-tight">
            <b className="block text-[14px] [overflow-wrap:anywhere]">{r.vacancy}</b>
            <span className="mt-0.5 block text-[13px] leading-snug [overflow-wrap:anywhere] text-(--ap-muted)">
              {[r.client, r.outlet].filter(Boolean).join(", ")}
            </span>
          </div>
          <div role="cell" className="min-w-0">
            <StageMark row={r} />
            <MatchMark m={matchFor(r)} />
          </div>
          <div role="cell" className="min-w-0">
            <NextState row={r} />
          </div>
          <div role="cell">{menuFor(r)}</div>
        </div>
      ))}
    </div>
  );
}

const OPTED_OUT_HINT = "This person turned off \"Show me in the talent pool\" or paused their account. Do not suggest them for other roles.";

/** How far along the hiring journey the person is, as on the board: new application short, shortlisting most of the way, shortlisted and beyond full. */
const journeyPercent = (r: ApplicantRow) => (r.stage <= 0 ? 35 : r.stage === 1 ? (r.shortlisted ? 100 : 70) : 100);

function NextState({ row: r }: { row: ApplicantRow }) {
  // Approved DK_XApplicants board: the next step in bold, with a short journey bar underneath.
  return (
    <div className="min-w-0 leading-tight" title={`Documents ${r.documentsPercent}% · Profile ${r.profilePercent}%`}>
      {r.poolOptedOut ? (
        <span className="block text-[13px] font-semibold text-(--ap-ink-2)" title={OPTED_OUT_HINT}>
          Opted out of suggestions
        </span>
      ) : r.nextAction ? (
        <span className="block text-[14px] font-bold [overflow-wrap:anywhere] text-(--ap-ink)">
          {r.needsAttention ? <span className="sr-only">Needs attention: </span> : null}
          {r.nextAction}
        </span>
      ) : (
        <span className="block text-[13px] text-(--ap-muted)">Nothing waiting</span>
      )}
      <span className="mt-2 block h-[5px] w-[110px] overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ap-violet)_14%,var(--ap-surface))]" aria-hidden="true">
        <span className="block h-full rounded-full bg-(--ap-violet)" style={{ width: `${journeyPercent(r)}%` }} />
      </span>
    </div>
  );
}

/* ---------- stacked cards (phones, narrow containers) ---------- */

function ApplicantCards({ rows, menuFor, sel }: { rows: ApplicantRow[]; menuFor: (r: ApplicantRow) => React.ReactNode; sel: Sel }) {
  // Phone rule: two lines. Name + stage, then the role and the one thing that needs doing.
  return (
    <ul className={`${CARD_LIST} ad-dtable min-[768px]:rounded-xl min-[768px]:border min-[768px]:border-(--ap-line) min-[768px]:bg-(--ap-surface) min-[768px]:px-4 @min-[820px]:hidden`}>
      {rows.map((r) => (
        <li key={r.id} className={CARD_ITEM}>
          <div className="flex items-center gap-2.5">
            <span className="max-[767px]:hidden"><Tick on={sel.selected.has(r.id)} label={`Select ${r.name}`} onChange={() => sel.toggle(r.id)} /></span>
            <InitialsAvatar name={r.name} applicationId={r.id} size={36} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-2">
                <Link href={applicantHref(r.id)} className="min-w-0 truncate text-[15px] font-bold text-(--ap-ink)">
                  {r.name}
                </Link>
                {r.needsAttention ? <span aria-label="Needs attention" className="size-2 shrink-0 rounded-full bg-(--ap-rose)" /> : null}
              </div>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={`${r.vacancy} · ${[r.client, r.outlet].filter(Boolean).join(", ")}`}>
                {r.vacancy} · {r.poolOptedOut ? "Opted out of suggestions" : r.nextAction ?? `Applied ${formatDateTime(r.appliedAt)}`}
              </span>
            </div>
            <span className="shrink-0"><StageMark row={r} /></span>
            <span className="max-[767px]:hidden">{menuFor(r)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
