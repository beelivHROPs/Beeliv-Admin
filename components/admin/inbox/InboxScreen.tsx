"use client";

/**
 * Inbox, the approved WhatsApp-style board (lead 2026-11-30): the main sidebar shrinks to icons while it is open; the
 * conversation list on the left (search + one scrolling row of chips), the chat on the right, details hidden until asked
 * for. Phones show one at a time: the list, then /admin/inbox/[id] full screen. Data: lib/admin/inbox/cases.ts.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { CircleAlert, LockKeyhole, Mail, MessageSquareText, Search, X } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import { toast } from "@/components/ui/toast";
import { RestrictedError } from "@/lib/admin/adapter";
import { NotFoundError } from "@/lib/admin/inbox/adapter";
import {
  assignCase, caseSource, createJobHref, getCaseFull, inboxIsLive, listCases, noteCase, replyCase, statusCase, subscribeCases, type CaseFull, type CaseList, type CaseMessage, type CaseRow, type CaseSource,
  type CaseStatus, type CaseType, type CaseView, CASE_TYPES, typeFromUrl,
} from "@/lib/admin/inbox/cases";
import { updateWorkforceRequest } from "@/lib/admin/inbox/service";
import type { WorkforceRequestStatus } from "@/lib/admin/inbox/types";
import { holdSidebarCollapsed } from "@/lib/admin/sidebar";
import { errorMessage } from "@/lib/shared/error-messages";
import { SourceCard } from "./SourceCard";

export const STATUS: Record<CaseStatus, { label: string; tone: ChipTone }> = {
  new: { label: "New", tone: "plum" },
  open: { label: "Open", tone: "info" },
  waiting: { label: "Waiting on sender", tone: "warn" },
  escalated: { label: "Escalated", tone: "bad" },
  resolved: { label: "Resolved", tone: "ok" },
};
export const CHIPS: { key: CaseView; label: string }[] = [
  { key: "all", label: "All" }, { key: "unread", label: "Unread" }, { key: "late", label: "Late" }, { key: "mine", label: "Mine" }, { key: "unassigned", label: "Unassigned" },
  { key: "new", label: "New" }, { key: "open", label: "Open" }, { key: "waiting", label: "Waiting" }, { key: "escalated", label: "Escalated" }, { key: "resolved", label: "Resolved" },
];
export const SOURCE: Record<string, string> = {
  request: "Staff request", support: "Support", enquiry: "Website", talent: "Talent message", "training-enquiry": "Training enquiry", "staff-support": "Staff support", "client-support": "Client support",
  "workforce-request": "Staff request", "candidate-feedback": "Candidate feedback", "applicant-documents": "Applicant documents", "technical-account": "Technical / account", "cant-attend": "Can't attend",
};
export const REQUEST_STATUS: { value: WorkforceRequestStatus; label: string }[] = [
  { value: "submitted", label: "Submitted" }, { value: "under-review", label: "Under review" }, { value: "in-recruitment", label: "In recruitment" },
  { value: "candidates-submitted", label: "Candidates submitted" }, { value: "closed", label: "Closed" },
];
const ZONE = "Africa/Lagos";
export const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(iso));
export const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: ZONE }).format(new Date(iso)).toUpperCase();
export function dayLabel(iso: string) {
  const d = day(iso), now = Date.now();
  if (d === day(new Date(now).toISOString())) return "Today";
  if (d === day(new Date(now - 86_400_000).toISOString())) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: ZONE }).format(new Date(iso));
}
const stamp = (iso: string) => (iso ? (dayLabel(iso) === "Today" ? clock(iso) : dayLabel(iso)) : "");
export const full = (iso: string) => (iso ? `${dayLabel(iso)}, ${clock(iso)}` : "Not yet");
export const waited = (iso: string) => {
  const h = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
  return h >= 48 ? `${Math.floor(h / 24)} days` : `${Math.max(1, h)} h`;
};
export const title = (c: CaseRow) => c.clientName || c.senderName;

type Load<T> = { data: T | null; error: "" | "restricted" | "notfound" | "failed" };
const reasonOf = (e: unknown): Load<never>["error"] => (e instanceof RestrictedError ? "restricted" : e instanceof NotFoundError ? "notfound" : "failed");

/** The app's own polling: the list every 60 s and an open chat every 20 s, while the tab is visible. */
function usePoll(run: () => void, ms: number) {
  useEffect(() => {
    const go = () => document.visibilityState === "visible" && run();
    const t = window.setInterval(go, ms);
    document.addEventListener("visibilitychange", go);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", go);
    };
  }, [run, ms]);
}

export function useList(view: CaseView, search: string, type: CaseType | null = null) {
  const [state, setState] = useState<Load<CaseList>>({ data: null, error: "" });
  const [pages, setPages] = useState(1);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      let out = await listCases(view, search, undefined, type);
      for (let i = 1; i < pages && out.more; i++) {
        const next = await listCases(view, search, out.items.at(-1)?.lastMessageAt, type);
        const known = new Set(out.items.map((r) => r.id));
        out = { ...next, items: [...out.items, ...next.items.filter((r) => !known.has(r.id))] };
      }
      if (mine === turn.current) setState({ data: out, error: "" });
    } catch (e) {
      // A failed refresh keeps what is on screen; only a first load (or lost access) shows the error.
      if (mine === turn.current) setState((s) => (s.data && reasonOf(e) === "failed" ? s : { data: null, error: reasonOf(e) }));
    }
  }, [view, search, pages, type]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const off = subscribeCases(() => void load());
    return () => {
      window.clearTimeout(first);
      off();
    };
  }, [load]);
  usePoll(load, 60_000);
  return { ...state, retry: load, more: () => setPages((p) => p + 1) };
}

export function useCase(id: string | null) {
  const [state, setState] = useState<Load<CaseFull> & { id: string | null }>({ id: null, data: null, error: "" });
  const turn = useRef(0);
  const load = useCallback(async () => {
    if (!id) return;
    const mine = ++turn.current;
    try {
      const data = await getCaseFull(id, document.visibilityState === "visible");
      if (mine === turn.current) setState({ id, data, error: "" });
    } catch (e) {
      if (mine === turn.current) setState((s) => (s.id === id && s.data && reasonOf(e) === "failed" ? s : { id, data: null, error: reasonOf(e) }));
    }
  }, [id]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const off = subscribeCases(() => void load());
    return () => {
      window.clearTimeout(first);
      off();
    };
  }, [load]);
  usePoll(load, 20_000);
  return state.id === id ? { ...state, retry: load } : { id, data: null, error: "" as const, retry: load };
}

function Problem({ error, what, retry }: { error: Load<never>["error"]; what: string; retry: () => void }) {
  if (error === "restricted") return <EmptyState icon={LockKeyhole} title="You do not have access to this" description={`Your role cannot open ${what}. If you think this is a mistake, contact a Beeliv administrator.`} />;
  if (error === "notfound")
    return <EmptyState icon={Mail} title="Conversation not found" description="It may belong to a client you no longer cover." action={<Link href="/admin/inbox" className="ap-btn ap-btn-s">Back to Inbox</Link>} />;
  return <EmptyState icon={CircleAlert} title="Something went wrong" description={`We could not load ${what}. Check your connection and try again.`} action={<button type="button" onClick={retry} className="ap-btn ap-btn-p">Try again</button>} />;
}

export function InboxScreen({ caseId }: { caseId?: string }) {
  const router = useRouter();
  const [view, setView] = useState<CaseView>("all");
  const [type, setType] = useState<CaseType | null>(typeFromUrl);
  // ?q= opens the list already searched (e.g. "Other conversations with this client").
  const [text, setText] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("q") ?? "").slice(0, 100)));
  const [search, setSearch] = useState(text);
  const [sel, setSel] = useState<string | null>(caseId ?? null);
  const [details, setDetails] = useState(false);
  const list = useList(view, search, type);
  const one = useCase(sel);
  const frame = useRef<HTMLDivElement>(null);
  const listSize = useSize("bv-admin-inbox-list", 360, 240, 760);
  useEffect(() => holdSidebarCollapsed(), []);
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const counts = list.data?.counts ?? {};
  const onPhonePage = caseId !== undefined;

  function open(e: React.MouseEvent, id: string) {
    if (window.innerWidth < 720 || e.metaKey || e.ctrlKey || e.shiftKey) return; // phones and new tabs follow the link
    e.preventDefault();
    setSel(id);
    window.history.replaceState(null, "", `/admin/inbox/${id}`);
  }
  function back() {
    if (window.innerWidth < 720) return router.push("/admin/inbox");
    setSel(null);
    window.history.replaceState(null, "", "/admin/inbox");
  }

  return (
    <div className={onPhonePage ? "max-[719px]:h-full" : ""}>
      <h1 className={`ap-serif m-0 mb-3 text-[30px] min-[720px]:[@media(max-height:780px)]:sr-only max-[719px]:text-[26px] ${onPhonePage ? "max-[719px]:sr-only" : ""}`}>Inbox</h1>
      <div className={`grid overflow-hidden rounded-[20px] border border-(--ap-line) bg-(--ap-surface) max-[719px]:rounded-none max-[719px]:border-0 ${onPhonePage ? "max-[719px]:h-full" : ""} min-[720px]:h-[calc(100dvh/var(--ps-zoom,1)-170px)] min-[720px]:min-h-[360px] min-[720px]:[@media(max-height:780px)]:h-[calc(100dvh/var(--ps-zoom,1)-124px)] min-[720px]:grid-cols-[min(var(--inbox-list),calc(100%-340px))_minmax(0,1fr)] min-[720px]:grid-rows-[minmax(0,1fr)] ${details && one.data ? "min-[1280px]:grid-cols-[min(var(--inbox-list),calc(100%-680px))_minmax(0,1fr)_310px]" : ""}`} style={{ "--inbox-list": `${listSize.width}px` } as CSSProperties} ref={frame}>
        {/* LIST */}
        <section aria-label="Conversations" className={`relative min-h-0 min-w-0 flex-col border-r border-(--ap-line) min-[720px]:flex ${onPhonePage ? "hidden" : "flex max-[719px]:border-0"}`}>
          <div className="border-b border-(--ap-line-2) p-3.5 pb-2.5">
            <div className="flex gap-2">
              <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-(--ap-line) px-3">
                <Search className="size-[18px] shrink-0 text-(--ap-muted)" aria-hidden="true" />
                <span className="sr-only">Search conversations</span>
                <input type="search" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} placeholder="Search name, message or reference" autoComplete="off" className="min-w-0 flex-1 bg-transparent text-[15px] text-(--ap-ink) outline-none [&::-webkit-search-cancel-button]:hidden" />
                {text ? <button type="button" aria-label="Clear search" onClick={() => setText("")} className="ap-hit"><X className="size-4" aria-hidden="true" /></button> : null}
              </label>
              <SelectMenu variant="compact" label="Type" align="right" value={type ?? "all"} onChange={(v) => setType(v === "all" ? null : (v as CaseType))} options={[{ value: "all", label: "All types" }, ...CASE_TYPES]} className={`h-11! shrink-0 rounded-xl! ${type ? "border-(--ap-violet)! text-(--ap-violet)!" : "border-(--ap-line)!"}`} />
            </div>
            <div role="group" aria-label="Show" className="pill-row mt-2.5 flex gap-1.5 py-0.5">
              {CHIPS.map((c) => {
                const on = view === c.key;
                return (
                  <button key={c.key} type="button" aria-pressed={on} onClick={() => setView(c.key)} className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap ${on ? "border-(--ap-violet) bg-(--ap-violet) text-white" : "border-(--ap-line) bg-(--ap-surface) text-(--ap-ink-2) hover:bg-(--ap-line-2)"}`}>
                    {c.label}
                    {counts[c.key] ? <span className={on ? "text-white/80" : c.key === "late" ? "text-(--ap-bad,#b42335)" : "text-(--ap-muted)"}>{counts[c.key]}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.error ? (
              <Problem error={list.error} what="the Inbox" retry={list.retry} />
            ) : !list.data ? (
              <div className="flex flex-col gap-3 p-4" role="status" aria-label="Loading conversations">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="ap-shimmer h-16 rounded-xl" />)}</div>
            ) : list.data.items.length === 0 ? (
              <EmptyState icon={search ? Search : Mail} title={search ? "No results" : view === "all" && !type ? "Your Inbox is clear" : "Nothing here"} description={search ? `Nothing matches "${search}".` : view === "all" && !type ? "Client requests, support messages and website enquiries show up here." : "No conversations in this view."} action={search || view !== "all" || type ? <button type="button" onClick={() => { setText(""); setView("all"); setType(null); }} className="ap-btn ap-btn-s ap-btn-sm">Show all</button> : undefined} />
            ) : (
              <ul className="m-0 list-none p-0">
                {list.data.items.map((c) => <Row key={c.id} c={c} on={c.id === sel} onOpen={open} />)}
                {list.data.more ? <li className="p-3 text-center"><button type="button" onClick={list.more} className="ap-btn ap-btn-s ap-btn-sm">Show more</button></li> : null}
              </ul>
            )}
          </div>
          <Divider label="Resize conversation list" size={listSize} edge="right" frame={frame} />
        </section>

        {/* CHAT */}
        <section aria-label="Conversation" className={`min-h-0 min-w-0 bg-(--ap-bg) min-[720px]:block ${onPhonePage ? "max-[719px]:h-full" : "hidden"}`}>
          {!sel ? (
            <div className="flex h-full items-center justify-center p-6"><EmptyState icon={MessageSquareText} title="Choose a conversation" description="Pick one from the list to read it and reply." /></div>
          ) : one.error ? (
            <div className="flex h-full items-center justify-center p-6"><Problem error={one.error} what="this conversation" retry={one.retry} /></div>
          ) : !one.data ? (
            <div className="flex flex-col gap-4 p-6" role="status" aria-label="Loading conversation"><div className="ap-shimmer h-12 rounded-xl" /><div className="ap-shimmer h-24 w-2/3 rounded-xl" /><div className="ap-shimmer h-20 w-1/2 self-end rounded-xl" /></div>
          ) : (
            <Chat key={sel} c={one.data} canManage={list.data?.canManage ?? false} canAssignOthers={list.data?.canAssignOthers ?? false} detailsOpen={details} onDetails={() => setDetails((d) => !d)} onBack={back} />
          )}
        </section>

        {details && one.data ? (
          <aside aria-label="Details" className="relative min-h-0 border-l border-(--ap-line) bg-(--ap-surface) max-[1279px]:fixed max-[1279px]:inset-y-0 max-[1279px]:right-0 max-[1279px]:z-[60] max-[1279px]:w-[min(340px,100vw)] max-[1279px]:shadow-2xl">
            <div className="h-full overflow-y-auto p-4">
              <Details c={one.data} canManage={list.data?.canManage ?? false} onClose={() => setDetails(false)} onClient={(n) => { setView("all"); setText(n); setSearch(n); }} />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/* ---- drag to resize (like WhatsApp desktop and VS Code); the width is remembered on this device ---- */
type Size = { width: number; min: number; max: number; set: (w: number) => void; reset: () => void };
const sizeListeners = new Set<() => void>();
const sizes = new Map<string, number>();
function readSize(key: string, fallback: number) {
  if (!sizes.has(key)) {
    let saved = NaN;
    try {
      saved = Number(window.localStorage.getItem(key));
    } catch {
      // Storage unavailable: the default width.
    }
    sizes.set(key, saved > 0 ? saved : fallback);
  }
  return sizes.get(key) as number;
}
function useSize(key: string, fallback: number, min: number, max: number): Size {
  const clamp = (w: number) => Math.round(Math.min(max, Math.max(min, w)));
  const raw = useSyncExternalStore(
    (l) => {
      sizeListeners.add(l);
      return () => void sizeListeners.delete(l);
    },
    () => readSize(key, fallback),
    () => fallback,
  );
  const set = (w: number) => {
    sizes.set(key, clamp(w));
    try {
      window.localStorage.setItem(key, String(clamp(w)));
    } catch {
      // Kept in memory only.
    }
    sizeListeners.forEach((l) => l());
  };
  return { width: clamp(raw), min, max, set, reset: () => set(fallback) };
}

/** The line between two panes: drag it, use the arrow keys, or double-click to go back to the normal width. */
function Divider({ label, size, edge, frame, className = "" }: { label: string; size: Size; edge: "left" | "right"; frame: RefObject<HTMLDivElement | null>; className?: string }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const dir = edge === "right" ? 1 : -1;
  // Never wider than the room there really is, so dragging back responds at once.
  const limit = (w: number) => Math.min(w, (frame.current?.offsetWidth ?? 2000) - 340);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={size.width}
      aria-valuemin={size.min}
      aria-valuemax={size.max}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, w: e.currentTarget.parentElement?.offsetWidth ?? size.width };
      }}
      onPointerMove={(e) => {
        if (start.current) size.set(limit(start.current.w + (e.clientX - start.current.x) * dir));
      }}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onLostPointerCapture={() => (start.current = null)}
      onDoubleClick={size.reset}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          size.set(limit(size.width + (e.key === "ArrowRight" ? 24 : -24) * dir));
        } else if (e.key === "Home") size.reset();
      }}
      className={`group absolute inset-y-0 z-20 w-[11px] cursor-col-resize touch-none outline-none max-[719px]:hidden ${edge === "right" ? "-right-[6px]" : "-left-[6px]"} ${className}`}
    >
      <span className="absolute inset-y-0 left-[5px] w-px bg-transparent transition-colors group-hover:w-[3px] group-hover:bg-(--ap-violet) group-focus-visible:w-[3px] group-focus-visible:bg-(--ap-violet) group-active:w-[3px] group-active:bg-(--ap-violet)" aria-hidden="true" />
    </div>
  );
}

function Row({ c, on, onOpen }: { c: CaseRow; on: boolean; onOpen: (e: React.MouseEvent, id: string) => void }) {
  return (
    <li className="border-b border-(--ap-line-2)">
      <Link href={`/admin/inbox/${c.id}`} prefetch={false} onClick={(e) => onOpen(e, c.id)} aria-current={on ? "true" : undefined} className={`grid grid-cols-[44px_minmax(0,1fr)_auto] gap-x-3 px-4 py-3 ${on ? "bg-(--ap-tint) shadow-[inset_3px_0_0_var(--ap-violet)]" : "hover:bg-(--ap-line-2)"}`}>
        <AdminAvatar name={title(c)} size={44} />
        <span className="min-w-0 leading-tight">
          <b className="block truncate text-[15px] text-(--ap-ink)">{title(c)}</b>
          <span className="mt-0.5 block truncate text-[12.5px] text-(--ap-muted)">{SOURCE[c.source] ?? "Message"} · {c.subject}</span>
          <span className={`mt-1 block truncate text-[13.5px] ${c.unread ? "font-bold text-(--ap-ink)" : "text-(--ap-ink-2)"}`}>{c.previewMine ? "You: " : ""}{c.preview}</span>
        </span>
        <span className="flex flex-col items-end gap-1.5">
          {c.late ? <span className="text-[12px] font-bold whitespace-nowrap text-(--ap-bad,#b42335)">{waited(c.waitingSince)} late</span> : <span className="text-[12px] whitespace-nowrap text-(--ap-muted)">{stamp(c.lastMessageAt)}</span>}
          {c.unread ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--ap-violet) px-1.5 text-[11px] font-bold text-white" aria-label={`${c.unread} unread`}>{c.unread}</span> : null}
          <StatusChip tone={STATUS[c.status].tone}>{STATUS[c.status].label}</StatusChip>
        </span>
      </Link>
    </li>
  );
}

function Chat({ c, canManage, canAssignOthers, detailsOpen, onDetails, onBack }: { c: CaseFull; canManage: boolean; canAssignOthers: boolean; detailsOpen: boolean; onDetails: () => void; onBack: () => void }) {
  const r = c.row;
  const [mode, setMode] = useState<"reply" | "note">(r.canReply ? "reply" : "note");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const last = c.messages.at(-1)?.id;
  const [source, setSource] = useState<CaseSource | null>(null);
  // Re-read with the conversation, so a request's progress stays current.
  useEffect(() => {
    let cancelled = false;
    void caseSource(r.id).then((s) => !cancelled && setSource(s));
    return () => {
      cancelled = true;
    };
  }, [r.id, r.revision]);
  useEffect(() => {
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight; // never scrolls the page itself
  }, [last]);

  async function run(work: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await work();
      if (done) toast.add({ title: done, type: "success" });
      return true;
    } catch (e) {
      toast.add({ title: "That didn't go through", description: errorMessage(e), type: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function send(resolve: boolean) {
    const body = text.trim();
    if (!body || busy) return;
    // The text is kept when it fails, so nothing typed is ever lost.
    if (await run(() => (mode === "note" ? noteCase(r, body) : replyCase(r, body, resolve)), mode === "note" ? "Note added" : resolve ? "Sent and resolved" : "Sent")) setText("");
  }
  async function changeStatus(next: string) {
    if (next === r.status) return;
    let reason = "";
    if (next === "escalated") {
      const ok = await confirmAction({
        tone: "caution", title: "Escalate to the Head of Operations?", description: "They are alerted and can see the whole conversation, with your reason.", confirmLabel: "Escalate",
        input: { label: "Reason", placeholder: "What do they need to know?", min: 3, max: 500, onChange: (v: string) => { reason = v; } },
      });
      if (!ok) return;
    }
    await run(() => statusCase(r, next as Exclude<CaseStatus, "new">, reason.trim()), "Status updated");
  }
  const max = mode === "note" ? 2000 : 1000;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-(--ap-line) bg-(--ap-surface) px-4 py-2.5">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="ap-hit text-[26px] leading-none min-[720px]:hidden">‹</button>
        <AdminAvatar name={title(r)} size={40} />
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-[16px] text-(--ap-ink)">{title(r)}</b>
          <span className="block truncate text-[13px] text-(--ap-muted)">{r.subject} · {r.reference}</span>
        </div>
        {canManage ? (
          <div className="max-[480px]:hidden">
            <SelectMenu variant="compact" label="Status" align="right" value={r.status} onChange={(v) => void changeStatus(v)} options={(["new", "open", "waiting", "escalated", "resolved"] as const).filter((s) => s !== "new" || r.status === "new").map((s) => ({ value: s, label: STATUS[s].label }))} className="border-(--ap-line)!" />
          </div>
        ) : <StatusChip tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusChip>}
        {canManage && canAssignOthers ? (
          <div className="max-[1023px]:hidden">
            <SelectMenu variant="compact" label="Assigned to" align="right" value={r.assignedTo?.id ?? "none"} onChange={(v) => void run(() => assignCase(r, v === "none" ? null : v), v === "none" ? "Unassigned" : "Assigned")} options={[{ value: "none", label: "Unassigned" }, ...c.people.map((p) => ({ value: p.id, label: p.name })), ...(r.assignedTo && !c.people.some((p) => p.id === r.assignedTo?.id) ? [{ value: r.assignedTo.id, label: r.assignedTo.name }] : [])]} className="max-w-[190px] border-(--ap-line)!" />
          </div>
        ) : null}
        <button type="button" onClick={onDetails} aria-pressed={detailsOpen} aria-label={detailsOpen ? "Hide details" : "Show details"} title="Details" className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full border ${detailsOpen ? "border-(--ap-violet) text-(--ap-violet)" : "border-(--ap-line) text-(--ap-ink-2) hover:bg-(--ap-line-2)"}`}><InfoIcon /></button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 max-[719px]:px-3">
        <Messages items={c.messages} source={source} />
        <div ref={end} />
      </div>

      {canManage ? (
        <form className={`border-t px-4 pt-2 pb-3 ${mode === "note" ? "border-[#e2c46b] bg-[#fff7de] dark:bg-(--ap-surface)" : "border-(--ap-line) bg-(--ap-surface)"}`} onSubmit={(e: FormEvent) => { e.preventDefault(); void send(false); }}>
          <div className="mb-2 flex items-center gap-1" role="tablist" aria-label="Write">
            {r.canReply ? <Tab on={mode === "reply"} onClick={() => setMode("reply")}>Reply</Tab> : null}
            <Tab on={mode === "note"} onClick={() => setMode("note")}>Internal note</Tab>
            {mode === "note" ? <span className="ml-auto text-[12.5px] font-bold text-[#8a6100]">Only Beeliv sees this</span> : null}
          </div>
          {!r.canReply ? <p className="m-0 mb-2 text-[13px] text-(--ap-ink-2)">Website visitors have no account. Call or email them using the details above, then note what was agreed.</p> : null}
          <div className="flex items-end gap-2">
            <textarea aria-label={mode === "note" ? "Internal note" : "Reply"} rows={2} value={text} maxLength={max} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(false); } }} placeholder={mode === "note" ? "Write a note for your team" : `Reply to ${r.senderName}`} className="ap-input min-h-[52px] flex-1 resize-none [@media(max-height:780px)]:h-[52px]!" />
            {mode === "reply" && r.status !== "resolved" ? <button type="button" disabled={busy || !text.trim()} onClick={() => void send(true)} className="ap-btn ap-btn-s max-[1023px]:hidden">Reply &amp; resolve</button> : null}
            <button type="submit" disabled={busy || !text.trim()} className="ap-btn ap-btn-p">{busy ? "Sending..." : mode === "note" ? "Add note" : "Send"}</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[20px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.1" />
    </svg>
  );
}

function Tab({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" role="tab" aria-selected={on} onClick={onClick} className={`inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-bold ${on ? "bg-(--ap-tint) text-(--ap-violet)" : "text-(--ap-muted) hover:text-(--ap-ink)"}`}>{children}</button>;
}

function Messages({ items, source }: { items: CaseMessage[]; source: CaseSource | null }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
      {items.map((m, i) => {
        const first = i === 0 || day(items[i - 1].at) !== day(m.at);
        return (
          <li key={m.id} className="flex flex-col gap-2.5">
            {first ? <span className="self-center rounded-full border border-(--ap-line) bg-(--ap-surface) px-3 py-0.5 text-[12px] font-semibold text-(--ap-muted)">{dayLabel(m.at)}</span> : null}
            {i === 0 && m.kind === "inbound" && source ? (
              <SourceCard s={source} footer={`${m.by} · ${clock(m.at)}`} />
            ) : m.kind === "system" ? (
              <span className="self-center text-center text-[12.5px] text-(--ap-muted)">{m.body} · {m.by}, {clock(m.at)}</span>
            ) : m.kind === "note" ? (
              <div className="max-w-[76%] self-center rounded-2xl border border-dashed border-[#e2c46b] bg-[#fff7de] px-4 py-2.5 text-[14px] text-[#4a3a10]">
                <b className="block text-[12.5px] text-[#8a6100]">Internal note · only Beeliv sees this</b>
                <span className="break-words whitespace-pre-wrap">{m.body}</span>
                <span className="mt-1 block text-[12px] text-[#8a6100]">{m.by} · {clock(m.at)}</span>
              </div>
            ) : (
              <div className={`max-w-[72%] rounded-2xl px-4 py-2.5 text-[15px] leading-snug max-[719px]:max-w-[86%] ${m.kind === "reply" ? "self-end rounded-tr-md bg-(--ap-violet) text-white" : "self-start rounded-tl-md border border-(--ap-line) bg-(--ap-surface) text-(--ap-ink)"}`}>
                <span className="break-words whitespace-pre-wrap">{m.body}</span>
                <span className={`mt-1 block text-[12px] ${m.kind === "reply" ? "text-right text-white/75" : "text-(--ap-muted)"}`}>{m.by} · {clock(m.at)}</span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Details({ c, canManage, onClose, onClient }: { c: CaseFull; canManage: boolean; onClose: () => void; onClient: (name: string) => void }) {
  const r = c.row;
  const [source, setSource] = useState<CaseSource | null>(null);
  useEffect(() => {
    let off = false;
    if (r.source === "request") void caseSource(r.id).then((s) => !off && setSource(s));
    return () => { off = true; };
  }, [r.id, r.source, r.revision]);
  const jobHref = canManage ? createJobHref(source, r.outletName) : null;
  const rows: [string, ReactNode][] = [
    ["From", r.senderName], ...(r.clientName ? ([["Client", r.clientName]] as [string, ReactNode][]) : []), ...(r.outletName ? ([["Outlet", r.outletName]] as [string, ReactNode][]) : []),
    ["Type", SOURCE[r.source] ?? "Message"], ["Reference", r.reference], ["Status", <StatusChip key="s" tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusChip>],
    ["Assigned", r.assignedTo?.name ?? "Nobody yet"], ["Opened", full(r.createdAt)], ["First reply", full(r.firstReplyAt)],
    ...(c.earlier
      ? ([["Other conversations", r.clientName ? <button key="o" type="button" onClick={() => onClient(r.clientName)} className="font-semibold text-(--ap-violet) hover:underline">{c.earlier} with this client ›</button> : `${c.earlier} with this client`]] as [string, ReactNode][])
      : []),
  ];
  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="m-0 text-[17px] font-extrabold">Details</h2>
        <button type="button" onClick={onClose} aria-label="Close details" className="inline-flex size-10 items-center justify-center rounded-xl hover:bg-(--ap-line-2)"><X className="size-5" aria-hidden="true" /></button>
      </div>
      <dl className="m-0">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 border-t border-(--ap-line-2) py-2.5 first:border-t-0">
            <dt className="text-[13px] font-semibold text-(--ap-muted)">{k}</dt>
            <dd className="m-0 min-w-0 text-right text-[14px] font-semibold break-words text-(--ap-ink)">{v}</dd>
          </div>
        ))}
      </dl>
      {jobHref ? <Link href={jobHref} className="ap-btn ap-btn-p mt-3 h-11 w-full justify-center text-white!">Create job from this request</Link> : null}
      {canManage && inboxIsLive() && r.source === "request" ? <RequestStatus id={r.id} /> : null}
    </>
  );
}

/** A staff request also has its own progress, which the client sees in their app. Separate from the conversation's status. */
function RequestStatus({ id }: { id: string }) {
  const [value, setValue] = useState<string>("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await updateWorkforceRequest(id, value as WorkforceRequestStatus, "");
      setValue("");
      toast.add({ title: "Request progress updated", type: "success" });
    } catch (e) {
      toast.add({ title: "We couldn't update the request", description: errorMessage(e), type: "error" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 rounded-2xl bg-(--ap-tint-soft) p-3.5">
      <b className="block text-[14px]">Request progress</b>
      <p className="mt-0.5 mb-2 text-[13px] text-(--ap-muted)">The client sees this in their app.</p>
      <SelectMenu label="Request progress" value={value} placeholder="Choose the new stage" options={REQUEST_STATUS} onChange={setValue} />
      <button type="button" disabled={!value || busy} onClick={() => void save()} className="ap-btn ap-btn-p ap-btn-sm mt-2.5 w-full justify-center">{busy ? "Saving..." : "Update progress"}</button>
    </div>
  );
}
