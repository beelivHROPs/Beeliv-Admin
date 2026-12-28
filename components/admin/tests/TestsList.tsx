"use client";

/**
 * Tests & Forms list (HR). Same skeleton as Vacancies: PageHeading with the primary action at the right, ONE white card
 * with tabs (All / Tests / Appraisals), search, a Status filter and Sort, a table when the container is wide and stacked
 * rows when narrow, then "Showing n of m" + Show more. Tab, search and filters live in the URL.
 *
 * Reused: PageHeading / EmptyState (applicant primitives), listKit (ListCard, ListToolbar, useBatch, table classes),
 * ShowMore, Client StatusChip (via parts), ErrorPanel, RowMenu, confirmAction, useUrlParams.
 */
import { useCan } from "@/lib/admin/role-access";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhoneTestsList } from "./PhoneTests";
import Link from "next/link";
import { useRef, useState } from "react";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { ChevronRight, FileText, Plus, Search, X } from "@/components/applicant/icons";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { RowMenu } from "@/components/admin/overview/RowMenu";
import { useUrlParams } from "@/components/admin/applicants/url";
import { BODY_ROW, CARD_ITEM, CARD_LIST, EMPTY_CARD, HEAD_ROW, ListCard, ListSkeleton, ListToolbar, TABLE_CARD, TH, useBatch } from "@/components/admin/listKit";
import { ShowMore } from "@/components/admin/ShowMore";
import { formatDateTime } from "@/lib/admin/sort";
import { duplicateForm, setFormStatus, useForms } from "@/lib/admin/tests/hooks";
import type { FormQuery, FormRow, FormSort, FormTab, FormsPage } from "@/lib/admin/tests/adapter";
import type { FormStatus } from "@/lib/forms/types";
import { StatusChip } from "@/components/client/StatusChip";
import { AUDIENCE_LABEL, FormStatusChip, KIND_LABEL, KindChip, NEW_FORM_HREF, Notice, Restricted, formHref, resultsHref } from "./parts";

/** People > Appraisals (lead 2026-12-28): staff appraisals and forms only. Applicant tests live in each job's Test step
 *  and their answers on the applicant's own page. Tabs are the status: Active, Drafts, Closed. */
const STATUS_TABS: { key: FormStatus; label: string }[] = [
  { key: "published", label: "Active" },
  { key: "draft", label: "Drafts" },
  { key: "archived", label: "Closed" },
];
const KIND: FormTab = "appraisals";
const NEW_APPRAISAL_HREF = `${NEW_FORM_HREF}?kind=appraisal`;
const SORTS: { value: FormSort; label: string }[] = [
  { value: "updated", label: "Last updated" },
  { value: "title", label: "Title (A to Z)" },
];

export function TestsList() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneTestsList /> : <DesktopTestsList />;
}

function DesktopTestsList() {
  const canManage = useCan("tests.manage");
  const url = useUrlParams();
  const sort: FormSort = SORTS.some((s) => s.value === url.get("sort")) ? (url.get("sort") as FormSort) : "updated";
  const rawStatus = url.get("status");
  const status: FormStatus = STATUS_TABS.some((t) => t.key === rawStatus) ? (rawStatus as FormStatus) : "published";
  const batch = useBatch([url.get("q"), status, sort].join("|"));
  const query: FormQuery = { search: url.get("q"), tab: KIND, status, sort, pageSize: batch.limit };

  const live = useForms(query);
  const [shown, setShown] = useState<FormsPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;
  const [notice, setNotice] = useState<string | null>(null);

  const [searchText, setSearchText] = useState(query.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearch = (v: string) => {
    setSearchText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => url.set({ q: v.trim() || undefined }), 250);
  };
  const clearAll = () => {
    setSearchText("");
    url.set({ q: undefined });
  };
  const filtersActive = !!query.search;
  const anyNarrowing = filtersActive;

  const newButton = !canManage ? undefined : (
    <Link href={NEW_APPRAISAL_HREF} className="ap-btn ap-btn-p h-12 px-5 text-[15px] font-semibold text-white!">
      <Plus className="size-4" aria-hidden="true" /> New appraisal
    </Link>
  );
  const heading = (right?: React.ReactNode) => <PageHeading title="Appraisals" right={right} />;

  if (live.status === "error") {
    return (
      <>
        {heading()}
        <ErrorPanel title="We could not load the appraisals" retry={live.retry} />
      </>
    );
  }
  if (live.status === "restricted") {
    return (
      <>
        {heading()}
        <Restricted what="Appraisals" />
      </>
    );
  }
  if (!page) return <ListSkeleton title="Appraisals" label="Loading appraisals" />;

  if (page.workspaceEmpty) {
    return (
      <>
        {heading(newButton)}
        <div className={EMPTY_CARD}>
          <EmptyState icon={FileText} title="No appraisals yet" description="Create an appraisal or form to hear from Beeliv staff or a client's staff. Drafts stay private until you publish them." action={newButton} />
        </div>
      </>
    );
  }

  const archive = async (r: FormRow) => {
    const ok = await confirmAction({
      tone: "caution",
      title: `Archive "${r.title}"?`,
      description: "No one can take it. Results are kept.",
      confirmLabel: "Archive",
    });
    if (!ok) return;
    await setFormStatus(r.id, "archived");
    setNotice(`"${r.title}" was archived.`);
  };
  const duplicate = async (r: FormRow) => {
    const copy = await duplicateForm(r.id);
    setNotice(`A draft copy was created: "${copy.title}".`);
  };

  const menuFor = (r: FormRow) => (
    <RowMenu
      label={`Actions for ${r.title}`}
      items={[
        ...(canManage ? [{ label: "Open and edit", href: formHref(r.id) }] : []),
        { label: "View results", href: resultsHref(r.id) },
        ...(canManage ? [{ label: "Duplicate", onSelect: () => void duplicate(r) }] : []),
        ...(canManage && r.status !== "archived" ? [{ label: "Archive", tone: "danger" as const, onSelect: () => void archive(r) }] : []),
      ]}
    />
  );
  const refreshing = live.status === "loading";

  return (
    <div>
      {heading(newButton)}
      {notice ? <Notice kind="ok" onClose={() => setNotice(null)}>{notice}</Notice> : null}
      <ListCard flat title="Appraisals" summary={`${page.total} ${page.total === 1 ? "item" : "items"}${anyNarrowing ? " match your filters" : ""}`}>
        <ListToolbar
          tabsLabel="Filter by status"
          tabs={STATUS_TABS.map((t) => ({ key: t.key, label: t.label }))}
          tab={status}
          onTab={(k: FormStatus) => url.set({ status: k === "published" ? undefined : k })}
          search={{ value: searchText, onChange: onSearch, label: "Search appraisals", placeholder: "Search title or client" }}
          filters={[]}
          sort={{ value: sort, options: SORTS, onChange: (v) => url.set({ sort: v === "updated" ? undefined : v }) }}
        />
        <div className={`@container transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
          {page.total === 0 ? (
            <div className="py-6">
              <EmptyState
                icon={Search}
                title={filtersActive ? "Nothing matches your search" : status === "draft" ? "No drafts" : status === "archived" ? "Nothing closed yet" : "No active appraisals"}
                description={filtersActive ? "Check the spelling, or try another title or client." : "Create one with the New appraisal button."}
                action={
                  anyNarrowing ? (
                    <button type="button" onClick={clearAll} className="ap-btn ap-btn-s ap-btn-sm">
                      <X className="size-4" aria-hidden="true" /> Clear search
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <Table rows={page.rows} menuFor={menuFor} />
              <Cards rows={page.rows} menuFor={menuFor} />
            </>
          )}
        </div>
        <ShowMore shown={page.rows.length} total={page.total} onMore={batch.more} onClear={filtersActive ? clearAll : null} />
      </ListCard>
    </div>
  );
}

function Who({ r }: { r: FormRow }) {
  const text = `For: ${r.vacancyTitle ? `${r.vacancyTitle} applicants` : AUDIENCE_LABEL[r.audience]}${r.clientName ? ` (${r.clientName})` : ""}`;
  return (
    <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={text}>
      {text}
    </span>
  );
}

const COLS = "grid-cols-[minmax(0,2.4fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_40px]";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Board line under the title: who it is for, then the question count. */
function forLine(r: FormRow): string {
  const who = r.audience === "applicants" ? (r.vacancyTitle ? `For ${r.vacancyTitle} applicants` : "For applicants") : r.audience === "staff" ? "For Beeliv staff" : "For a client's staff";
  return `${who}${r.clientName ? ` (${r.clientName})` : ""} · ${plural(r.questionCount, "question", "questions")}`;
}

function Table({ rows }: { rows: FormRow[]; menuFor: (r: FormRow) => React.ReactNode }) {
  return (
    <div role="table" aria-label="Tests and forms" className={`${TABLE_CARD} ad-dtable hidden rounded-xl border border-(--ap-line) bg-(--ap-surface) @min-[720px]:block`}>
      <div role="row" className={`grid ${COLS} items-end gap-x-4 ${HEAD_ROW}`}>
        <span role="columnheader" className={TH}>Title</span>
        <span role="columnheader" className={TH}>Type</span>
        <span role="columnheader" className={TH}>Status</span>
        <span role="columnheader" className={TH}>Answers</span>
        <span role="columnheader" className="sr-only">Open</span>
      </div>
      {rows.map((r) => (
        <div key={r.id} role="row" className={`grid ${COLS} items-center gap-x-4 ${BODY_ROW} min-h-[68px]`}>
          <div role="cell" className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-(--ap-tint) text-(--ap-violet)">
              <FileText className="size-[18px]" />
            </span>
            <div className="min-w-0 leading-tight">
              <Link href={formHref(r.id)} className="block truncate text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet)" title={r.title}>
                {r.title}
              </Link>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={forLine(r)}>
                {forLine(r)}
              </span>
            </div>
          </div>
          <div role="cell" className="min-w-0">
            {/* Board colours: Test plum, Appraisal amber (phones keep KindChip). */}
            <StatusChip tone={r.kind === "test" ? "plum" : "warn"}>{KIND_LABEL[r.kind]}</StatusChip>
          </div>
          <div role="cell" className="min-w-0">
            <FormStatusChip status={r.status} />
          </div>
          <span role="cell" className="text-[15px] font-semibold tabular-nums">
            {r.submissionCount > 0 ? (
              <Link href={resultsHref(r.id)} className="text-(--ap-ink) hover:text-(--ap-violet)">{r.submissionCount}</Link>
            ) : (
              <span>0</span>
            )}
          </span>
          <div role="cell" aria-hidden="true" className="flex justify-center text-(--ap-faint)">
            <ChevronRight className="size-[18px]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Cards({ rows, menuFor }: { rows: FormRow[]; menuFor: (r: FormRow) => React.ReactNode }) {
  return (
    <ul className={`${CARD_LIST} ad-dtable min-[768px]:rounded-xl min-[768px]:border min-[768px]:border-(--ap-line) min-[768px]:bg-(--ap-surface) min-[768px]:px-4 @min-[720px]:hidden`}>
      {rows.map((r) => (
        <li key={r.id} className={CARD_ITEM}>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1 leading-tight">
              <Link href={formHref(r.id)} className="block truncate text-[15px] font-bold text-(--ap-ink)">
                {r.title}
              </Link>
              <Who r={r} />
            </div>
            {menuFor(r)}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <KindChip kind={r.kind} />
            <FormStatusChip status={r.status} />
          </div>
          <p className="mt-1.5 truncate text-[12px] text-(--ap-muted) tabular-nums">
            {plural(r.questionCount, "question", "questions")} · {plural(r.submissionCount, "submission", "submissions")} · Updated {formatDateTime(r.updatedAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}
