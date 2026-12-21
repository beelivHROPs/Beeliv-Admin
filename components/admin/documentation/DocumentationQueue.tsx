"use client";

/**
 * Central Documentation queue (HR, spec 30.3). Tabs: Needs Review / Missing /
 * Resubmission Required / Verified. Rows open the exact protected record
 * (/admin/recruitment/documentation/[id]). Layout reflows by the CONTAINER's
 * width: a real table when there is room, stacked cards otherwise.
 * Document status is separate from the person's, application's and
 * assignment's status; only the document status is shown here.
 * Bulk selection is deliberately not built (optional in the brief).
 * Reused: FilterTabs, EmptyState/PageHeading (applicant primitives),
 * SearchField + FilterSelect (components/client/records-filters), StatusChip
 * (components/client), ErrorPanel (staff), Initials (admin overview).
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowRight, FileText } from "@/components/applicant/icons";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useIsPhone } from "@/components/applicant/motion";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { ScopeGate, ScopeNote } from "@/components/admin/ScopeNote";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { Initials } from "@/components/admin/overview/Sections";
import { CARD_ITEM, CARD_LIST, EMPTY_CARD, ListSkeleton, useBatch, ListCard, ListToolbar, NoResults, type FilterDef } from "@/components/admin/listKit";
import { ShowMore } from "@/components/admin/ShowMore";
import { formatDateTime } from "@/lib/admin/sort";
import { useDocumentQueue } from "@/lib/admin/documentation/hooks";
import { documentHref } from "@/lib/admin/documentation/links";
import { DOCUMENT_SORTS, type DocumentQuery, type DocumentQueuePage, type DocumentRow, type DocumentTab } from "@/lib/admin/documentation/types";
import { DocStatusChip } from "./parts";
import { PhoneDocumentation } from "./PhoneDocumentation";
import { useIsPhone as usePaPhone } from "@/components/admin/phone/useIsPhone";

const ANY = "__any";
const withAny = (label: string, opts: string[]) => [{ value: ANY, label }, ...opts.map((o) => ({ value: o, label: o }))];

/** Overview links use ?status=needs-review|missing|resubmitted|verified|pending. */
function tabFromParam(p: string | null): DocumentTab {
  if (p === "missing" || p === "verified") return p;
  if (p === "resubmitted" || p === "resubmission" || p === "resubmission-required") return "resubmission";
  return "needs-review";
}

const EMPTY_BY_TAB: Record<DocumentTab, { title: string; description: string }> = {
  "needs-review": { title: "Nothing waiting for review", description: "Documents people upload show here until HR verifies them." },
  missing: { title: "No missing documents", description: "Required documents that have not been uploaded yet show here." },
  resubmission: { title: "No resubmissions pending", description: "Documents sent back for a new upload, and new versions that came back, show here." },
  verified: { title: "No verified documents yet", description: "Documents HR has verified show here." },
};

/** Phone gets the PA_Documentation list; desktop keeps the board below unchanged. */
export function DocumentationQueue() {
  const phone = usePaPhone();
  if (phone === null) return null;
  return phone ? <PhoneDocumentation /> : <DesktopDocumentationQueue />;
}

function DesktopDocumentationQueue() {
  const params = useSearchParams();
  const phone = useIsPhone();
  const [filters, setQuery] = useState<Omit<DocumentQuery, "pageSize">>({
    search: "",
    tab: tabFromParam(params.get("status")),
    docType: "",
    vacancy: "",
    reviewer: "",
    sort: DOCUMENT_SORTS.some((o) => o.value === params.get("sort")) ? (params.get("sort") as string) : "newest",
    page: 1,
  });
  const batch = useBatch(JSON.stringify(filters));
  const query: DocumentQuery = { ...filters, pageSize: batch.limit };
  const live = useDocumentQueue(query);
  // Keep showing the previous results while a new filter loads (no skeleton flash).
  const [shown, setShown] = useState<DocumentQueuePage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;

  const [searchText, setSearchText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const patch = (p: Partial<DocumentQuery>) => setQuery((q) => ({ ...q, ...p, page: 1 }));
  const onSearch = (v: string) => {
    setSearchText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => patch({ search: v.trim() }), 250);
  };
  const setSort = (v: string) => {
    patch({ sort: v });
    const next = new URLSearchParams(window.location.search);
    if (v === "newest") next.delete("sort");
    else next.set("sort", v);
    const qs = next.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  };
  const clearAll = () => {
    setSearchText("");
    setQuery((q) => ({ ...q, search: "", docType: "", vacancy: "", reviewer: "", page: 1 }));
  };
  const filtered = !!(query.search || query.docType || query.vacancy || query.reviewer);
  const filteredOrNull = filtered ? clearAll : null;

  const heading = (
    <>
      <PageHeading title="Documentation" />
      <ScopeNote />
    </>
  );

  if (live.status === "error" || live.status === "restricted") {
    return (
      <>
        {heading}
        <ErrorPanel title={live.status === "restricted" ? "The documentation queue is not available for this account" : "We could not load the documentation queue"} retry={live.retry} />
      </>
    );
  }
  if (!page) return <ListSkeleton title="Documentation" label="Loading documents" />;

  if (page.workspaceEmpty) {
    return (
      <>
        {heading}
        <ScopeGate>
          <div className={EMPTY_CARD}>
            <EmptyState icon={FileText} title="No documents to manage yet" description="Documents applicants and staff upload show here for review, with their status and history." />
          </div>
        </ScopeGate>
      </>
    );
  }

  const refreshing = live.status === "loading";
  const reviewerOptions = [{ value: ANY, label: "Any reviewer" }, { value: "__none", label: "Unassigned" }, ...page.facets.reviewers.map((r) => ({ value: r, label: r }))];
  const filterDefs: FilterDef[] = [
    { key: "type", label: "Document type", value: query.docType || ANY, onChange: (v) => patch({ docType: v === ANY ? "" : v }), options: withAny("All document types", page.facets.docTypes) },
    { key: "vacancy", label: "Vacancy or staff", value: query.vacancy || ANY, onChange: (v) => patch({ vacancy: v === ANY ? "" : v }), options: withAny("All vacancies and staff", page.facets.vacancies) },
    { key: "reviewer", label: "Reviewer", value: query.reviewer || ANY, onChange: (v) => patch({ reviewer: v === ANY ? "" : v }), options: reviewerOptions },
  ];

  return (
    <div>
      {heading}
      <DocStats counts={page.tabCounts} />

      <ListCard flat title="Documents" summary={`${page.total} ${page.total === 1 ? "document" : "documents"}${filtered ? " match your filters" : " in this tab"}`}>
      <ListToolbar
        tabsLabel="Filter documents by status"
        tabs={[
          { key: "needs-review", label: phone ? "Needs review" : "To review", count: page.tabCounts["needs-review"] },
          { key: "missing", label: "Missing", count: page.tabCounts.missing },
          { key: "resubmission", label: phone ? "Resubmission required" : "Re-upload", count: page.tabCounts.resubmission },
          { key: "verified", label: "Verified", count: page.tabCounts.verified },
        ]}
        tab={query.tab}
        onTab={(k: DocumentTab) => patch({ tab: k })}
        search={{ value: searchText, onChange: onSearch, label: "Search documents", placeholder: phone ? "Search person, reference or document" : "Search person or document" }}
        groups={[
          { key: "type", title: "Document type", filters: [filterDefs[0]] },
          { key: "context", title: "Vacancy or staff", filters: [filterDefs[1]] },
          { key: "reviewer", title: "Reviewer", filters: [filterDefs[2]] },
        ]}
        onClearFilters={() => patch({ docType: "", vacancy: "", reviewer: "" })}
        resultCount={page.total}
        sort={{ value: query.sort, options: DOCUMENT_SORTS, onChange: setSort }}
      />
      <div className={`@container transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
        {page.total === 0 ? (
          <div className="py-6">
            {filtered ? (
              <NoResults
                noun="documents"
                filters={filterDefs}
                search={query.search}
                onClearSearch={() => {
                  setSearchText("");
                  patch({ search: "" });
                }}
                onClear={clearAll}
              />
            ) : (
              <EmptyState icon={FileText} {...EMPTY_BY_TAB[query.tab]} />
            )}
          </div>
        ) : (
          <>
            <PersonCards rows={page.rows} />
            <QueueCards rows={page.rows} />
          </>
        )}
      </div>

      <ShowMore shown={page.rows.length} total={page.total} onMore={batch.more} onClear={filteredOrNull} />
      </ListCard>
    </div>
  );
}

/* ---------- desktop: one card per person (DK_XDocumentation board) ---------- */

/** Board stat cards. Only real counts: "Across n people", "Reminders sent" and "Ready to start" are not in the data. */
function DocStats({ counts }: { counts: Record<DocumentTab, number> }) {
  const cards: [string, number][] = [
    ["To review", counts["needs-review"]],
    ["Missing", counts.missing],
    ["Re-upload asked", counts.resubmission],
    ["Verified", counts.verified],
  ];
  return (
    <div className="mb-5 hidden grid-cols-4 gap-4 min-[768px]:grid">
      {cards.map(([label, n]) => (
        <div key={label} className="ap-card rounded-[18px] px-6 py-5">
          <p className="text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase">{label}</p>
          <p className="mt-1.5 text-[28px] leading-none font-bold text-(--ap-ink) tabular-nums">{n}</p>
        </div>
      ))}
    </div>
  );
}

/** Board document chips: a mark instead of the status dot. Same tone tokens as StatusChip. */
const WARN = "bg-(--ap-warn-bg) text-(--ap-warn)";
const MARK: Record<DocumentRow["status"], [string, string]> = {
  "needs-review": ["!", WARN],
  resubmitted: ["!", WARN],
  "resubmission-required": ["×", "bg-(--ap-rose-bg) text-(--ap-rose)"],
  missing: ["–", "bg-(--ap-mute-bg,var(--ap-line-2)) text-(--ap-mute,var(--ap-muted))"],
  verified: ["✓", "bg-(--ap-ok-bg) text-(--ap-ok)"],
};
const toReview = (r: DocumentRow) => r.status === "needs-review" || r.status === "resubmitted";

/** Groups the loaded rows by person, keeping the queue's order. */
function byPerson(rows: DocumentRow[]): { key: string; docs: DocumentRow[] }[] {
  const map = new Map<string, DocumentRow[]>();
  for (const r of rows) {
    const key = `${r.owner.kind}:${r.owner.id}`;
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  return [...map.entries()].map(([key, docs]) => ({ key, docs }));
}

function PersonCards({ rows }: { rows: DocumentRow[] }) {
  return (
    <ul aria-label="Documents by person" className="ad-dtable m-0 hidden list-none flex-col gap-4 p-0 @min-[720px]:flex">
      {byPerson(rows).map(({ key, docs }) => {
        const first = docs[0];
        const pending = docs.filter(toReview);
        const target = pending[0] ?? first;
        return (
          <li key={key} className={`ad-clickrow grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] items-center gap-x-6 rounded-[18px] border border-(--ap-line) bg-(--ap-surface) px-6 py-5 hover:bg-(--ap-tint-soft)`}>
            <div className="flex min-w-0 items-center gap-3.5">
              <AdminAvatar name={first.owner.name} personId={first.owner.kind === "staff" ? first.owner.id : null} placementId={first.owner.kind === "applicant" ? first.owner.id : null} size={46} />
              <div className="min-w-0 leading-tight">
                <Link href={documentHref(target.id)} className="block truncate text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet)">
                  {first.owner.name}
                </Link>
                <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={first.context}>
                  {first.context.replace(", ", " · ")}
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-(--ap-faint)">{first.owner.kind === "staff" ? "Staff" : "Applicant"}</span>
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap gap-2" data-no-row>
              {docs.map((d) => (
                <Link key={d.id} href={documentHref(d.id)} title={`${d.docType}: ${d.requiredAction}`} className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold whitespace-nowrap hover:opacity-85 ${MARK[d.status][1]}`}>
                  <span aria-hidden="true">{MARK[d.status][0]}</span>
                  {d.docType}
                </Link>
              ))}
            </div>
            <Link href={documentHref(target.id)} data-no-row className="ap-btn ap-btn-p ap-btn-sm h-12 gap-2 pr-1.5 pl-5 text-[15px] font-semibold whitespace-nowrap text-white!">
              {pending.length ? `Review ${pending.length}` : "Open"}
              <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-white/15">
                <ArrowRight className="size-4" />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- stacked cards (phones, narrow containers) ---------- */

function QueueCards({ rows }: { rows: DocumentRow[] }) {
  return (
    <ul className={`${CARD_LIST} ad-dtable min-[768px]:rounded-xl min-[768px]:border min-[768px]:border-(--ap-line) min-[768px]:bg-(--ap-surface) min-[768px]:px-4 @min-[720px]:hidden`}>
      {rows.map((r) => (
        <li key={r.id} className={CARD_ITEM}>
          <div className="flex items-center gap-2.5">
            <Initials name={r.owner.name} size="size-9" />
            <div className="min-w-0 flex-1 leading-tight">
              <Link href={documentHref(r.id)} className="block truncate text-[15px] font-bold text-(--ap-ink)">
                {r.owner.name}
              </Link>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={`${r.docType}, ${r.context}`}>
                {r.docType} · {r.uploadedAt ? formatDateTime(r.uploadedAt) : "Not uploaded"}
              </span>
              <span className="mt-1 block"><DocStatusChip status={r.status} /></span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
