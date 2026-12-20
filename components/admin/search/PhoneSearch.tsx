"use client";

/**
 * Stage 3 phone Search, translated from the design sheet (project/PA_Search.dc.html): back, one search field,
 * "RECENT" heading and a card of rows. Same engine and data as desktop search (adminSearchProvider + engine.ts).
 * Lead-approved decisions (2026-12-20):
 *   one screen ........... the top-bar search button opens this page (no pop-up on phones)
 *   before typing ........ Recent = last 6 records opened from search on this phone (Clear), then Quick actions (max 4)
 *   typing ............... groups with "APPLICANTS 3" headings, 5 rows each, "See all N" row; matches in bold
 *   type filter .......... pill row of the types that matched, with counts; best match first (no sort on phone)
 *   rows ................. people: photo / silhouette; records: the sheet's square tile with the type's icon
 *   states ............... nothing found + tip, grey rows while loading, Try again
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import "@/components/admin/phone/pa.css";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { MIN_QUERY, highlightParts, parseTypePrefix, searchEntries } from "@/components/shared/search/engine";
import type { SearchEntry, SearchGroupDef } from "@/components/shared/search/types";
import { AdminSearchPage } from "./AdminSearchPage";
import { useAdminSearchProvider } from "./adminSearchProvider";

/** /admin/search: the sheet's Search on phones, the "See all results" page otherwise. */
export function SearchEntryPage() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneSearch /> : <AdminSearchPage />;
}

const NOOP = () => {};
const OPENED_KEY = "beeliv-phone-search-opened-admin";
type Opened = Pick<SearchEntry, "id" | "group" | "title" | "subtitle" | "href" | "person">;
const readOpened = (): Opened[] => {
  try {
    const v = JSON.parse(window.localStorage.getItem(OPENED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.href === "string" && typeof x.title === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
};
const writeOpened = (list: Opened[]) => {
  try {
    window.localStorage.setItem(OPENED_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    // Storage unavailable: Recent simply is not kept.
  }
};

const Chev = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;

function Bold({ text, terms }: { text: string; terms: string }) {
  return <>{highlightParts(text, terms).map((p, i) => (p.hit ? <b key={i} style={{ fontWeight: 800 }}>{p.t}</b> : <span key={i}>{p.t}</span>))}</>;
}

function Lead({ e, def }: { e: Pick<SearchEntry, "title" | "person">; def?: SearchGroupDef }) {
  if (e.person) return <AdminAvatar name={e.title} size={40} />;
  const Icon = def?.icon;
  return <span className="pa-tile-ic soft" aria-hidden="true">{Icon ? <Icon className="size-[18px]" /> : null}</span>;
}

function ResultRow({ e, def, terms, onOpen }: { e: Opened; def?: SearchGroupDef; terms: string; onOpen: () => void }) {
  return (
    <Link href={e.href} className="pa-row" onClick={onOpen}>
      <Lead e={e} def={def} />
      <span className="min-w-0 flex-1">
        <span className="pa-nm" style={{ fontWeight: terms ? 600 : 700 }}>{terms ? <Bold text={e.title} terms={terms} /> : e.title}</span>
        <span className="pa-sub">{[def?.singular, e.subtitle].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex-none text-[#1f1a20]"><Chev /></span>
    </Link>
  );
}

function Head({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="-mb-1.5 flex min-h-8 items-center justify-between"><span className="pa-cap">{children}</span>{action}</div>;
}

export function PhoneSearch() {
  const router = useRouter();
  const provider = useAdminSearchProvider(NOOP);
  const [text, setText] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [entries, setEntries] = useState<SearchEntry[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<Opened[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setOpened(readOpened());
      const q = new URLSearchParams(window.location.search).get("q");
      if (q) setText(q);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    let live = true;
    provider.load().then((list) => { if (live) { setEntries(list); setStatus("ready"); } }, () => live && setStatus("failed"));
    return () => { live = false; };
  }, [provider, attempt]);

  const parsed = useMemo(() => parseTypePrefix(text, provider.groups), [text, provider.groups]);
  const term = parsed.rest.trim();
  const searching = term.length >= MIN_QUERY;
  const groups = useMemo(() => (searching ? searchEntries(entries, provider.groups, term) : []), [entries, provider.groups, term, searching]);
  const pick = type ?? parsed.type;
  const shown = pick ? groups.filter((g) => g.key === pick) : groups;
  const total = groups.reduce((n, g) => n + g.entries.length, 0);
  const defOf = (key: string) => provider.groups.find((g) => g.key === key);
  const quick = provider.actions.filter((a) => a.quick && a.href).slice(0, 4);

  function remember(e: Opened) {
    const next = [{ id: e.id, group: e.group, title: e.title, subtitle: e.subtitle, href: e.href, person: e.person }, ...opened.filter((o) => o.href !== e.href)].slice(0, 6);
    setOpened(next);
    writeOpened(next);
  }

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex">
      <label className="pa-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
        <span className="sr-only">{provider.label}</span>
        <input type="search" autoFocus value={text} maxLength={100} onChange={(e) => { setText(e.target.value); setExpanded([]); }} onKeyDown={(e) => { if (e.key === "Enter" && shown[0]?.entries[0]) { remember(shown[0].entries[0]); router.push(shown[0].entries[0].href); } }} placeholder="Search people, jobs, clients" autoComplete="off" enterKeyHint="search" />
        {text ? <button type="button" aria-label="Clear search" onClick={() => { setText(""); setType(null); }} className="flex size-8 items-center justify-center"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button> : null}
      </label>
      </div>

      {!searching ? (
        <>
          {opened.length ? (
            <>
              <Head action={<button type="button" className="pa-link-btn" style={{ alignSelf: "auto", minHeight: 32, fontSize: 13.5 }} onClick={() => { setOpened([]); writeOpened([]); }}>Clear</button>}>Recent</Head>
              <div className="pa-card">{opened.map((e) => <ResultRow key={e.href} e={e} def={defOf(e.group)} terms="" onOpen={() => remember(e)} />)}</div>
            </>
          ) : null}
          {quick.length ? (
            <>
              <Head>Quick actions</Head>
              <div className="pa-card">
                {quick.map((a) => (
                  <Link key={a.id} href={a.href!} className="pa-row">
                    <span className="pa-tile-ic soft" aria-hidden="true"><a.icon className="size-[18px]" /></span>
                    <span className="min-w-0 flex-1"><span className="pa-nm" style={{ fontSize: 15 }}>{a.title}</span><span className="pa-sub">{a.category}</span></span>
                    <Chev />
                  </Link>
                ))}
              </div>
            </>
          ) : null}
          {!opened.length ? <p className="m-0 px-1 text-[13.5px] text-[#625a64]">{text.trim() ? `Type at least ${MIN_QUERY} letters.` : provider.hint}</p> : null}
        </>
      ) : status === "loading" ? (
        <div className="pa-card" role="status" aria-label="Searching">{[0, 1, 2, 3].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-xl" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
      ) : status === "failed" ? (
        <div className="pa-card">
          <p className="pa-empty">Search could not load. Check your connection and try again.</p>
          <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={() => { setStatus("loading"); setAttempt((n) => n + 1); }}>Try again</button></div>
        </div>
      ) : groups.length === 0 ? (
        <div className="pa-card"><p className="pa-empty">Nothing matches &quot;{term}&quot;. Try a name, a reference or a job title.</p></div>
      ) : (
        <>
          {groups.length > 1 ? (
            <div role="group" aria-label="Type" className="pa-pills">
              <button type="button" className="pa-pill" aria-pressed={!pick} onClick={() => setType(null)}>All {total}</button>
              {groups.map((g) => <button key={g.key} type="button" className="pa-pill" aria-pressed={pick === g.key} onClick={() => setType(g.key)}>{g.label} {g.entries.length}</button>)}
            </div>
          ) : null}
          {shown.map((g) => {
            const open = pick === g.key || expanded.includes(g.key);
            const rows = open ? g.entries : g.entries.slice(0, 5);
            return (
              <section key={g.key} className="flex flex-col gap-3">
                <Head>{g.label} {g.entries.length}</Head>
                <div className="pa-card">
                  {rows.map((e) => <ResultRow key={e.id} e={e} def={g.def} terms={term} onOpen={() => remember(e)} />)}
                  {!open && g.entries.length > 5 ? (
                    <button type="button" className="pa-row w-full border-x-0 border-b-0 bg-transparent text-left font-[inherit]" onClick={() => setExpanded((x) => [...x, g.key])}>
                      <span className="pa-nm min-w-0 flex-1" style={{ fontSize: 14.5, color: "var(--admin-primary)" }}>See all {g.entries.length} {g.label.toLowerCase()}</span><Chev />
                    </button>
                  ) : null}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
