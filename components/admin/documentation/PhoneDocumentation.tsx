"use client";

/**
 * Stage 3 phone Documentation queue (sheet PA_Documentation): search + Filters drawer (type, vacancy or staff,
 * reviewer, sort), status pills with counts, one card of rows (photo, name, "document · uploaded when", status chip).
 * Same hook and query as the desktop board (DocumentationQueue); desktop is untouched.
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useDocumentQueue } from "@/lib/admin/documentation/hooks";
import { documentHref } from "@/lib/admin/documentation/links";
import { DOCUMENT_SORTS, type DocumentQuery, type DocumentQueuePage, type DocumentRow, type DocumentTab } from "@/lib/admin/documentation/types";

const STEP = 30;
const TABS: [DocumentTab, string][] = [["needs-review", "To review"], ["missing", "Missing"], ["resubmission", "Re-upload"], ["verified", "Verified"]];

/** Chip wording and tone (pa-chip ok / wn / ro / mu). Shared with the phone document page. */
export function docChip(status: DocumentRow["status"]): [string, string] {
  if (status === "verified") return ["Verified", "ok"];
  if (status === "missing") return ["Missing", "ro"];
  if (status === "resubmission-required") return ["Re-upload asked", "ro"];
  return ["Check", "wn"];
}

/** "uploaded today" / "yesterday" / "3 days ago" / "on 14 Dec"; null when nothing was uploaded. */
export function uploadedWhen(iso: string | null): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((today.getTime() - new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()) / 86400000);
  if (days <= 0) return "uploaded today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return `on ${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

function tabFromParam(p: string | null): DocumentTab {
  if (p === "missing" || p === "verified") return p;
  if (p === "resubmitted" || p === "resubmission" || p === "resubmission-required") return "resubmission";
  return "needs-review";
}

const EMPTY: Record<DocumentTab, string> = {
  "needs-review": "Nothing waiting for review. Documents people upload show here until HR verifies them.",
  missing: "No missing documents.",
  resubmission: "No re-uploads pending.",
  verified: "No verified documents yet.",
};

export function PhoneDocumentation() {
  const params = useSearchParams();
  const [q, setQ] = useState<Omit<DocumentQuery, "pageSize">>({
    search: "",
    tab: tabFromParam(params.get("status")),
    docType: "",
    vacancy: "",
    reviewer: "",
    sort: DOCUMENT_SORTS.some((o) => o.value === params.get("sort")) ? (params.get("sort") as string) : "newest",
    page: 1,
  });
  const [limit, setLimit] = useState(STEP);
  const live = useDocumentQueue({ ...q, pageSize: limit });
  const [last, setLast] = useState<DocumentQueuePage | null>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  const [text, setText] = useState("");
  const [filters, setFilters] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const patch = (p: Partial<DocumentQuery>) => { setQ((s) => ({ ...s, ...p, page: 1 })); setLimit(STEP); };
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => patch({ search: v.trim() }), 250); };
  const narrowed = [q.docType, q.vacancy, q.reviewer].filter(Boolean).length + (q.sort !== "newest" ? 1 : 0);

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search documents" placeholder="Search person or document" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div role="group" aria-label="Status" className="pa-pills">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" className="pa-pill" aria-pressed={q.tab === t} onClick={() => patch({ tab: t })}>{label}{page ? ` ${page.tabCounts[t]}` : ""}</button>
        ))}
      </div>
      {live.status === "restricted" ? <div className="pa-card"><p className="pa-empty">The documentation queue is not available for this account.</p></div>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Documents could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading documents">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.workspaceEmpty ? <div className="pa-card"><p className="pa-empty">No documents to manage yet. Documents applicants and staff upload show here for review.</p></div>
        : page.total === 0 ? <div className="pa-card"><p className="pa-empty">{narrowed || q.search ? "Nothing matches. Try another name or clear the filters." : EMPTY[q.tab]}</p></div>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.map((r) => {
                const [label, tone] = docChip(r.status);
                const when = uploadedWhen(r.uploadedAt);
                return (
                  <Link key={r.id} href={documentHref(r.id)} className="pa-row">
                    <AdminAvatar name={r.owner.name} personId={r.owner.kind === "staff" ? r.owner.id : null} placementId={r.owner.kind === "applicant" ? r.owner.id : null} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm block">{r.owner.name}</span>
                      <span className="pa-sub block">{r.docType}{when ? ` · ${when}` : ""}</span>
                    </span>
                    <span className={`pa-chip ${tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{label}</span>
                  </Link>
                );
              })}
            </div>
            {page.rows.length < page.total ? <button type="button" className="pa-gbtn self-center" onClick={() => setLimit((n) => n + STEP)}>Show more</button> : null}
          </>
        )}

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn w-full" onClick={() => setFilters(false)}>Show results</button>}>
        <p className="pa-cap">Sort</p>
        {DOCUMENT_SORTS.map((o) => <PaSheetRow key={o.value} title={o.label} selected={q.sort === o.value} onClick={() => patch({ sort: o.value })} />)}
        <p className="pa-cap">Document type</p>
        <PaSheetRow title="All document types" selected={!q.docType} onClick={() => patch({ docType: "" })} />
        {(page?.facets.docTypes ?? []).map((t) => <PaSheetRow key={t} title={t} selected={q.docType === t} onClick={() => patch({ docType: t })} />)}
        <p className="pa-cap">Vacancy or staff</p>
        <PaSheetRow title="All vacancies and staff" selected={!q.vacancy} onClick={() => patch({ vacancy: "" })} />
        {(page?.facets.vacancies ?? []).map((v) => <PaSheetRow key={v} title={v} selected={q.vacancy === v} onClick={() => patch({ vacancy: v })} />)}
        <p className="pa-cap">Reviewer</p>
        <PaSheetRow title="Any reviewer" selected={!q.reviewer} onClick={() => patch({ reviewer: "" })} />
        <PaSheetRow title="Unassigned" selected={q.reviewer === "__none"} onClick={() => patch({ reviewer: "__none" })} />
        {(page?.facets.reviewers ?? []).map((r) => <PaSheetRow key={r} title={r} selected={q.reviewer === r} onClick={() => patch({ reviewer: r })} />)}
      </PaSheet>
    </div>
  );
}
