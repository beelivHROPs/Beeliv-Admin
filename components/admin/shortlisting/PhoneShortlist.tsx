"use client";

/**
 * Stage 3 phone Shortlisting, translated from the design sheet (project/PA_Shortlist.dc.html). Same service and bulk
 * actions as the desktop list (useShortlisting + bulkScreeningAction).
 *   job pills ...... All + each job with people to screen (sheet: Waiter / Cook / Barista)
 *   hint ........... the sheet's one line
 *   rows ........... photo, name, experience · documents, fit chip (Strong / Possible / Weak). Tap = select (tick on the
 *                    photo); the arrow opens the applicant.
 *   bottom button .. "Shortlist N selected"
 *   "..." .......... Put on hold / Reject (each asks for a note, as on desktop) / Move to talent pool, for the selection
 */
import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { TopbarMenu } from "@/components/admin/PhoneDetail";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { applicantHref } from "@/lib/admin/links";
import { bulkScreeningAction, useShortlisting } from "@/lib/admin/shortlisting/hooks";
import type { BulkAction, FitLabel, ShortlistingQuery } from "@/lib/admin/shortlisting/types";
import { explainCaught } from "@/lib/shared/error-messages";

const FIT: Record<FitLabel, { tone: string; text: string }> = { strong: { tone: "ok", text: "Strong" }, possible: { tone: "wn", text: "Possible" }, weak: { tone: "mu", text: "Weak" } };
const DONE: Record<BulkAction, string> = { shortlist: "shortlisted", hold: "put on hold", reject: "rejected", "talent-pool": "moved to the talent pool" };
const Ic = ({ d, s = 18 }: { d: ReactNode; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;

export function PhoneShortlist({ initialVacancy = "" }: { initialVacancy?: string }) {
  const [vacancyId, setVacancyId] = useState(initialVacancy);
  const [limit, setLimit] = useState(20);
  const query: ShortlistingQuery = { search: "", tab: "to-screen", vacancyId, experience: "", location: "", skill: "", documents: "", sort: "match", page: 1, pageSize: limit };
  const live = useShortlisting(query);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [menu, setMenu] = useState(false);
  const [noteFor, setNoteFor] = useState<BulkAction | null>(null);
  const [note, setNote] = useState("");
  const page = live.data;

  const router = useRouter();
  const selecting = selected.size > 0;
  // Tap opens the applicant; press-and-hold (450ms) starts selecting; while selecting, a tap adds/removes.
  const hold = useRef<{ t: ReturnType<typeof setTimeout> | null; fired: boolean; x: number; y: number }>({ t: null, fired: false, x: 0, y: 0 });
  const cancelHold = () => { if (hold.current.t) clearTimeout(hold.current.t); hold.current.t = null; };
  const tap = (id: string) => (selecting ? toggle(id) : router.push(applicantHref(id)));
  const press = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => { cancelHold(); hold.current = { fired: false, x: e.clientX, y: e.clientY, t: setTimeout(() => { hold.current.fired = true; navigator.vibrate?.(15); toggle(id); }, 450) }; },
    onPointerMove: (e: React.PointerEvent) => { if (Math.abs(e.clientX - hold.current.x) > 8 || Math.abs(e.clientY - hold.current.y) > 8) cancelHold(); },
    onPointerUp: cancelHold,
    onPointerCancel: cancelHold,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => { if (hold.current.fired) { hold.current.fired = false; return; } tap(id); },
  });
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  async function run(action: BulkAction, withNote?: string) {
    if (selected.size === 0 || busy) return;
    setBusy(true);
    try {
      const res = await bulkScreeningAction([...selected], { action, note: withNote });
      setNotice({ ok: true, text: `${res.changed} ${res.changed === 1 ? "applicant was" : "applicants were"} ${DONE[action]}.${res.skipped ? ` ${res.skipped} already ${res.skipped === 1 ? "was" : "were"} there.` : ""}` });
      setSelected(new Set());
      setNoteFor(null);
      setNote("");
      live.retry();
    } catch (e) {
      setNotice({ ok: false, text: explainCaught(e, "That could not be done. Nothing was changed. Please try again.", "application") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pa pa-body" style={{ gap: 12, paddingBottom: 96 }}>
      <TopbarMenu>
        <button type="button" className="pa-dk-rb flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]" aria-label="More actions" onClick={() => setMenu(true)}>
          <Ic d={<><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>} />
        </button>
      </TopbarMenu>

      {page && page.facets.vacancies.length > 0 ? (
        <div role="group" aria-label="Job" className="pa-pills">
          <button type="button" className="pa-pill" aria-pressed={!vacancyId} onClick={() => { setVacancyId(""); setSelected(new Set()); }}>All jobs</button>
          {page.facets.vacancies.map((v) => <button key={v.id} type="button" className="pa-pill" aria-pressed={vacancyId === v.id} onClick={() => { setVacancyId(v.id); setSelected(new Set()); }}>{v.name}</button>)}
        </div>
      ) : null}
      <p className="m-0 text-[13px] leading-snug text-[#625a64]">Screen new applicants: open one, read the answers, then shortlist or decline. Press and hold a person to select.</p>

      {notice ? (
        <div role={notice.ok ? "status" : "alert"} className="pa-card flex items-center gap-3 p-3.5">
          <span className={`pa-chip ${notice.ok ? "ok" : "ro"}`}><span className="pa-dot" aria-hidden="true" />{notice.ok ? "Done" : "Not done"}</span>
          <p className="m-0 min-w-0 flex-1 text-[14px] font-semibold">{notice.text}</p>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)} className="flex size-9 items-center justify-center text-[#625a64]"><Ic d={<path d="M6 6l12 12M18 6L6 18" />} /></button>
        </div>
      ) : null}

      {live.status === "restricted" ? (
        <div className="pa-card"><p className="pa-empty">Your role cannot open Shortlisting.</p></div>
      ) : live.status === "error" ? (
        <div className="pa-card"><p className="pa-empty">We could not load the people to screen. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
      ) : !page && live.status === "loading" ? (
        <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
      ) : !page || page.rows.length === 0 ? (
        <div className="pa-card"><p className="pa-empty">{vacancyId ? "Nobody left to screen for this job." : "Nobody is waiting to be screened. New applicants show up here."}</p></div>
      ) : (
        <>
          {selecting ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <b className="text-[14px]">{selected.size} selected</b>
              <span className="flex items-center gap-1">
                <button type="button" className="pa-link-btn" onClick={() => setSelected(selected.size === page.rows.length ? new Set() : new Set(page.rows.map((x) => x.id)))}>{selected.size === page.rows.length ? "Unselect all" : "Select all"}</button>
                <button type="button" aria-label="Cancel selection" title="Cancel selection" className="ml-1 flex size-10 items-center justify-center rounded-full border border-(--ap-line) bg-(--ap-surface) text-(--ap-ink)" onClick={() => setSelected(new Set())}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </span>
            </div>
          ) : null}
          <div className="pa-card overflow-hidden [&>div:first-child]:border-t-0">
            {page.rows.map((r) => {
              const on = selected.has(r.id);
              const fit = r.fitLabel ? FIT[r.fitLabel] : null;
              return (
                <div key={r.id} role="button" tabIndex={0} aria-pressed={selecting ? on : undefined}
                  aria-label={selecting ? `${on ? "Unselect" : "Select"} ${r.name}` : `Open ${r.name}. Press and hold to select`}
                  {...press(r.id)}
                  onKeyDown={(e) => { if (e.key === "Enter") tap(r.id); if (e.key === " ") { e.preventDefault(); toggle(r.id); } }}
                  className="pa-row select-none [-webkit-touch-callout:none]" style={{ minHeight: 64, cursor: "pointer", background: on ? "var(--admin-wash, #faf3f7)" : undefined }}>
                  {selecting ? <span aria-hidden="true" className="flex size-[22px] flex-none items-center justify-center rounded-full" style={on ? { background: "var(--admin-primary)", color: "#fff" } : { border: "1.5px solid #c9c0cc" }}>{on ? <Ic s={13} d={<path d="M5 12l5 5 9-10" />} /> : null}</span> : null}
                  <AdminAvatar name={r.name} placementId={r.id} size={40} />
                  <span className="min-w-0 flex-1"><span className="pa-nm">{r.name}</span><span className="pa-sub">{vacancyId ? "" : `${r.vacancy} · `}{r.experienceYears} {r.experienceYears === 1 ? "yr" : "yrs"} · docs {r.documentsPercent}%</span></span>
                  {fit ? <span className={`pa-chip ${fit.tone}`}><span className="pa-dot" aria-hidden="true" />{fit.text}</span> : null}
                </div>
              );
            })}
          </div>
          {page.rows.length < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={() => setLimit((l) => l + 20)}>Show more</button></div> : null}
        </>
      )}

      {selecting ? <div className="pa-foot pa-foot-bare fixed inset-x-0 bottom-0 z-30">
        <button type="button" className="pa-pbtn" disabled={busy || selected.size === 0} onClick={() => void run("shortlist")}>
          {`Shortlist ${selected.size} selected`}
        </button>
      </div> : null}

      <PaSheet title={selected.size ? `${selected.size} selected` : "Select people first"} open={menu} onClose={() => setMenu(false)}>
        <PaSheetRow title="Put on hold" sub="Asks for a short note" onClick={() => { setMenu(false); if (selected.size) setNoteFor("hold"); }} />
        <PaSheetRow title="Reject" sub="Asks for a short note" onClick={() => { setMenu(false); if (selected.size) setNoteFor("reject"); }} />
        <PaSheetRow title="Move to talent pool" sub="Keep for future jobs" onClick={() => { setMenu(false); void run("talent-pool"); }} />
      </PaSheet>
      <PaSheet title={noteFor === "reject" ? `Reject ${selected.size}` : `Put ${selected.size} on hold`} open={noteFor !== null} onClose={() => setNoteFor(null)}>
        <label className="pa-cap" htmlFor="sl-note">Note (required)</label>
        <textarea id="sl-note" className="pa-fld mt-2" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why? It is saved in each applicant's history." />
        <div className="mt-3 flex flex-col gap-2">
          <button type="button" className="pa-pbtn" disabled={busy || !note.trim()} onClick={() => noteFor && void run(noteFor, note.trim())}>{noteFor === "reject" ? "Reject" : "Put on hold"}</button>
          <button type="button" className="pa-link-btn self-center" onClick={() => setNoteFor(null)}>Cancel</button>
        </div>
      </PaSheet>
    </div>
  );
}
