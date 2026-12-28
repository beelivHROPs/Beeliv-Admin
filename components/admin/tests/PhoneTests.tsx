"use client";

/**
 * Stage 3 phone Tests and forms, from the design sheet:
 *   PA_Tests        pills (All / Tests / Appraisals / Drafts), one card of rows (tile, title, "Test · 12 questions ·
 *                   18 results", chip), then "New test or form" + "Assessments". Tap opens results (live) or the
 *                   builder (draft); press-and-hold opens the row's actions (edit, results, duplicate, archive).
 *   PA_TestResults  big title, "18 submissions · pass mark 70%", three tiles (Taken / Passed / Average), one card of
 *                   people (photo, "Submitted yesterday · 85%", Passed / Below pass). Appraisals: Summary / Responses.
 * Same hooks and writes as desktop (useForms, useResults, duplicateForm, setFormStatus).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useUrlParams } from "@/components/admin/applicants/url";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useCan } from "@/lib/admin/role-access";
import { useIncreaseSound } from "@/lib/admin/use-increase-sound";
import { duplicateForm, setFormStatus, useForms, useResults } from "@/lib/admin/tests/hooks";
import type { FormQuery, FormRow, FormSort, FormTab, FormsPage, ResultsPage, SubmissionRow } from "@/lib/admin/tests/adapter";
import type { FormStatus } from "@/lib/forms/types";
import { timeAgo } from "@/lib/client/format";
import { KIND_LABEL, NEW_FORM_HREF, STATUS_LABEL, SUBMISSION_LABEL, formHref, resultsHref, submissionHref } from "./parts";
import { X } from "@/components/applicant/icons";

const STEP = 30;
const TABS: { key: FormTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "tests", label: "Tests" },
  { key: "appraisals", label: "Appraisals" },
];
const SORTS: { value: FormSort; label: string }[] = [
  { value: "updated", label: "Last updated" },
  { value: "title", label: "Title (A to Z)" },
];
const STATUSES: FormStatus[] = ["draft", "published", "archived"];
const STATUS_CHIP: Record<FormStatus, { tone: string; text: string }> = { published: { tone: "ok", text: "Live" }, draft: { tone: "mu", text: "Draft" }, archived: { tone: "mu", text: "Archived" } };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const FILE = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>;
const PLUS = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

function Chip({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`pa-chip ${tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{children}</span>;
}
function Box({ children }: { children: React.ReactNode }) {
  return <div className="pa-card"><p className="pa-empty">{children}</p></div>;
}
function Loading() {
  return <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-xl" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>;
}
function SearchField({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  return (
    <label className="pa-search">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
      <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* ---------------- PA_Tests ---------------- */

export function PhoneTestsList() {
  const canManage = useCan("tests.manage");
  const router = useRouter();
  const url = useUrlParams();
  const rawTab = url.get("tab");
  const tab: FormTab = TABS.some((t) => t.key === rawTab) ? (rawTab as FormTab) : "all";
  const sort: FormSort = SORTS.some((s) => s.value === url.get("sort")) ? (url.get("sort") as FormSort) : "updated";
  const rawStatus = url.get("status");
  const status = (STATUSES as string[]).includes(rawStatus) ? (rawStatus as FormStatus) : "";
  const [limit, setLimit] = useState(STEP);
  const query: FormQuery = { search: url.get("q"), tab, status, sort, pageSize: limit };
  const live = useForms(query);
  const [last, setLast] = useState<FormsPage | null>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  const [text, setText] = useState(query.search);
  const [filters, setFilters] = useState(false);
  const [actionsFor, setActionsFor] = useState<FormRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (p: Record<string, string | undefined>) => { url.set(p); setLimit(STEP); };
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => set({ q: v.trim() || undefined }), 250); };
  const drafts = status === "draft" && tab === "all";
  const narrowed = (status && !drafts ? 1 : 0) + (sort !== "updated" ? 1 : 0);

  // Tap opens; press-and-hold (450ms) opens the row's actions.
  const hold = useRef<{ t: ReturnType<typeof setTimeout> | null; fired: boolean; x: number; y: number }>({ t: null, fired: false, x: 0, y: 0 });
  const cancelHold = () => { if (hold.current.t) clearTimeout(hold.current.t); hold.current.t = null; };
  const openOf = (r: FormRow) => (r.status === "draft" && canManage ? formHref(r.id) : resultsHref(r.id));
  const press = (r: FormRow) => ({
    onPointerDown: (e: React.PointerEvent) => { cancelHold(); hold.current = { fired: false, x: e.clientX, y: e.clientY, t: setTimeout(() => { hold.current.fired = true; navigator.vibrate?.(15); setActionsFor(r); }, 450) }; },
    onPointerMove: (e: React.PointerEvent) => { if (Math.abs(e.clientX - hold.current.x) > 8 || Math.abs(e.clientY - hold.current.y) > 8) cancelHold(); },
    onPointerUp: cancelHold,
    onPointerCancel: cancelHold,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: (e: React.MouseEvent) => { e.preventDefault(); if (hold.current.fired) { hold.current.fired = false; return; } router.push(openOf(r)); },
  });

  const archive = async (r: FormRow) => {
    setActionsFor(null);
    const ok = await confirmAction({ tone: "caution", title: `Archive "${r.title}"?`, description: "No one can take it. Results are kept.", confirmLabel: "Archive" });
    if (!ok) return;
    await setFormStatus(r.id, "archived");
    setNotice(`"${r.title}" was archived.`);
  };
  const duplicate = async (r: FormRow) => {
    setActionsFor(null);
    const copy = await duplicateForm(r.id);
    setNotice(`A draft copy was created: "${copy.title}".`);
  };

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <SearchField value={text} onChange={onSearch} label="Search tests and forms" placeholder="Search title or client" />
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div role="group" aria-label="Filter" className="pa-pills">
        {TABS.map((t) => <button key={t.key} type="button" className="pa-pill" aria-pressed={tab === t.key && !drafts} onClick={() => set({ tab: t.key === "all" ? undefined : t.key, status: drafts ? undefined : status || undefined })}>{t.label}{page && t.key === "all" && !drafts ? ` ${page.tabCounts.all}` : ""}</button>)}
        <button type="button" className="pa-pill" aria-pressed={drafts} onClick={() => set({ tab: undefined, status: drafts ? undefined : "draft" })}>Drafts</button>
      </div>
      {notice ? <div className="pa-card flex items-center gap-3 px-3.5 py-3" role="status"><span className="flex-1 text-[14px]">{notice}</span><button type="button" aria-label="Close" className="ap-hit -my-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-(--ap-muted)" onClick={() => setNotice(null)}><X className="size-4" aria-hidden="true" /></button></div> : null}
      {live.status === "restricted" ? <Box>Your role cannot open Tests and forms.</Box>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Tests and forms could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <Loading />
        : page.workspaceEmpty ? <Box>No tests or forms yet. Create a test to score applicants, or an appraisal form to hear from staff. Drafts stay private until you publish them.</Box>
        : page.total === 0 ? <Box>{query.search || narrowed ? "Nothing matches. Try another title or clear the filters." : drafts ? "No drafts." : "Nothing here yet."}</Box>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.map((r) => (
                <a key={r.id} href={openOf(r)} className="pa-row select-none" {...press(r)}>
                  <span className="pa-tile-ic soft">{FILE}</span>
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block">{r.title}</span>
                    <span className="pa-sub block">{KIND_LABEL[r.kind]} · {plural(r.questionCount, "question", "questions")}{r.status !== "draft" ? ` · ${plural(r.submissionCount, "result", "results")}` : ""}</span>
                  </span>
                  <Chip tone={STATUS_CHIP[r.status].tone}>{STATUS_CHIP[r.status].text}</Chip>
                </a>
              ))}
            </div>
            {page.rows.length < page.total ? <button type="button" className="pa-gbtn self-center" onClick={() => setLimit((n) => n + STEP)}>Show more</button> : null}
          </>
        )}
      <div className="flex flex-wrap gap-2">
        {canManage ? <Link href={NEW_FORM_HREF} className="pa-gbtn self-start">{PLUS}New test or form</Link> : null}
        <Link href="/admin/recruitment/assessments" className="pa-gbtn self-start">Assessments</Link>
      </div>

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn w-full" onClick={() => setFilters(false)}>Show results</button>}>
        <p className="pa-cap">Status</p>
        <PaSheetRow title="All statuses" selected={!status} onClick={() => set({ status: undefined })} />
        {STATUSES.map((s) => <PaSheetRow key={s} title={STATUS_LABEL[s]} selected={status === s} onClick={() => set({ status: s })} />)}
        <p className="pa-cap">Sort</p>
        {SORTS.map((s) => <PaSheetRow key={s.value} title={s.label} selected={sort === s.value} onClick={() => set({ sort: s.value === "updated" ? undefined : s.value })} />)}
      </PaSheet>

      <PaSheet title={actionsFor?.title ?? ""} open={!!actionsFor} onClose={() => setActionsFor(null)}>
        {actionsFor ? (
          <>
            {canManage ? <PaSheetRow href={formHref(actionsFor.id)} title="Open and edit" /> : null}
            <PaSheetRow href={resultsHref(actionsFor.id)} title="View results" sub={plural(actionsFor.submissionCount, "result", "results")} />
            {canManage ? <PaSheetRow onClick={() => void duplicate(actionsFor)} title="Duplicate" sub="Makes a draft copy" /> : null}
            {canManage && actionsFor.status !== "archived" ? <PaSheetRow onClick={() => void archive(actionsFor)} title={<span className="text-[#b4233c]">Archive</span>} sub="Nobody can take it after this" /> : null}
          </>
        ) : null}
      </PaSheet>
    </div>
  );
}

/* ---------------- PA_TestResults ---------------- */

const percentOf = (r: SubmissionRow) => (r.status !== "in-progress" ? r.score?.percent ?? null : null);

function resultChip(r: SubmissionRow, pass: number | null) {
  const p = percentOf(r);
  if (pass !== null && p !== null && r.score?.awaitingMarking === 0) return p >= pass ? <Chip tone="ok">Passed</Chip> : <Chip tone="ro">Below pass</Chip>;
  return <Chip tone={r.status === "marked" ? "ok" : r.status === "submitted" ? "wn" : "mu"}>{r.status === "submitted" ? "To mark" : SUBMISSION_LABEL[r.status]}</Chip>;
}

export function PhoneResults({ formId, summary }: { formId: string; summary: React.ReactNode }) {
  const url = useUrlParams();
  const [text, setText] = useState(url.get("q"));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => url.set({ q: v.trim() || undefined }), 250); };
  // All rows at once: the tiles (taken, passed, average) need every submission, and a test has few.
  const live = useResults(formId, { search: url.get("q"), sort: url.get("sort") === "oldest" ? "oldest" : "newest", pageSize: 500 });
  const [last, setLast] = useState<ResultsPage | null>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  // A new submission arriving while this page is open (never on first load): cutlery tick, as desktop.
  useIncreaseSound(page?.submittedTotal, "testCompleted", formId);

  if (live.status === "restricted") return <div className="pa pa-body"><Box>These results are outside your access.</Box></div>;
  if (live.status === "empty") return <div className="pa pa-body"><Box>This test or form does not exist, or it is outside your access.</Box></div>;
  if (live.status === "error" && !page) return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">The results could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div></div>;
  if (!page) return <div className="pa pa-body"><Loading /></div>;

  const { form } = page;
  const isTest = form.kind === "test";
  const view = !isTest && url.get("view") !== "responses" ? "summary" : "responses";
  const pass = isTest ? form.passMarkPercent : null;
  const scored = page.rows.map(percentOf).filter((p): p is number => p !== null);
  const passed = pass === null ? null : page.rows.filter((r) => { const p = percentOf(r); return p !== null && p >= pass && r.score?.awaitingMarking === 0; }).length;
  const toMark = page.rows.filter((r) => r.status === "submitted").length;
  const avg = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
  const tiles = isTest
    ? [
        { n: String(page.submittedTotal), l: "Taken" },
        passed !== null ? { n: String(passed), l: "Passed" } : { n: String(toMark), l: "To mark" },
        { n: avg === null ? "–" : `${avg}%`, l: "Average" },
      ]
    : null;

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div>
        <h1 className="pa-h1 break-words">{form.title}</h1>
        <span className="pa-sub mt-1 block whitespace-normal! text-[14px]!">
          {plural(page.submittedTotal, "submission", "submissions")}{pass !== null ? ` · pass mark ${pass}%` : ""}{form.status !== "published" ? ` · ${STATUS_LABEL[form.status]}` : ""}
        </span>
      </div>
      {tiles ? (
        <div className="grid grid-cols-3 gap-2">
          {tiles.map((t) => <div key={t.l} className="pa-card px-2 py-3 text-center"><b className="block text-[22px] leading-tight tabular-nums">{t.n}</b><span className="pa-sub block whitespace-normal!">{t.l}</span></div>)}
        </div>
      ) : (
        <div className="pa-seg" role="group" aria-label="Results view">
          <button type="button" aria-pressed={view === "summary"} onClick={() => url.set({ view: undefined })}>Summary</button>
          <button type="button" aria-pressed={view === "responses"} onClick={() => url.set({ view: "responses" })}>Responses</button>
        </div>
      )}
      {isTest ? <p className="pa-sub whitespace-normal! text-[13px]!">A score only helps you decide. It never rejects anyone, and written answers wait for a person to mark them.</p> : null}
      {view === "summary" ? summary : (
        <>
          <SearchField value={text} onChange={onSearch} label="Search submissions" placeholder="Search by name" />
          {page.total === 0 ? <Box>{url.get("q") ? "Nobody matches this search." : "No submissions yet. When someone submits this, it shows here."}</Box> : (
            <div className="pa-card overflow-hidden">
              {page.rows.map((r) => {
                const p = percentOf(r);
                return (
                  <Link key={r.id} href={submissionHref(formId, r.id)} className="pa-row">
                    <AdminAvatar name={r.takerName} personId={r.takerId} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm block">{r.takerName}</span>
                      <span className="pa-sub block">{r.submittedAt ? `Submitted ${timeAgo(r.submittedAt)}` : "Still taking it"}{p !== null ? ` · ${p}%` : ""}</span>
                    </span>
                    {resultChip(r, pass)}
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
      <Link href={formHref(form.id)} className="pa-gbtn self-start">Open the {isTest ? "test" : "form"}</Link>
    </div>
  );
}
