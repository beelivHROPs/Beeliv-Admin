"use client";

/**
 * Stage 3 phone HR coverage, from the design sheet:
 *   PA_Coverage      list: search, pills All / No HR / Late, one card of clients (HR in charge, or a red chip + Assign).
 *   PA_AssignClient  one client: client card, who covers it, and (Head of Operations) "Choose an HR officer" list with the
 *                    same outlet / in-charge choices as desktop, floating "Assign <name>" button.
 * Same data and writes as desktop (useHrCoverage, assignHr, unassignHr); the database re-checks hr.assign.
 */
import Link from "next/link";
import { clientRequestsHref } from "@/components/admin/clients/parts";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useUrlParams } from "@/components/admin/staff/parts";
import "@/components/admin/phone/pa.css";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/applicant/time";
import { explainCaught } from "@/lib/shared/error-messages";
import { assignHr, unassignHr, useHrCoverage, type CoverageClient, type HrCoverage } from "@/lib/admin/ops/hr-coverage";

type Quick = "all" | "no-hr" | "late";
const QUICK: { key: Quick; label: string }[] = [{ key: "all", label: "All" }, { key: "no-hr", label: "No HR" }, { key: "late", label: "Late" }];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LIST = "/admin/ops/hr-coverage";
const SEARCH_ICON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>;
const CHEVRON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;

function subLine(c: CoverageClient) {
  const req = c.lateRequests > 0 ? ` · ${c.lateRequests} late` : c.openRequests > 0 ? ` · ${plural(c.openRequests, "open request")}` : "";
  return `${plural(c.outlets.length, "outlet")} · ${c.staff} staff${req}`;
}

function Loading() {
  return <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-xl" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>;
}

export function PhoneCoverage() {
  const url = useUrlParams();
  const router = useRouter();
  const live = useHrCoverage(true);
  const raw = url.get("quick");
  const [quick, setQuickState] = useState<Quick>(raw === "no-hr" || raw === "late" ? raw : "all");
  const [text, setText] = useState(url.get("q"));
  const setQuick = (q: Quick) => { setQuickState(q); url.set({ quick: q === "all" ? undefined : q }); };
  const data = live.data;
  const clients = data?.clients ?? [];
  const counts: Record<Quick, number> = { all: clients.length, "no-hr": clients.filter((c) => !c.inCharge).length, late: clients.filter((c) => c.lateRequests > 0).length };
  const needle = text.trim().toLowerCase();
  const rows = clients
    .filter((c) => (quick === "no-hr" ? !c.inCharge : quick === "late" ? c.lateRequests > 0 : true))
    .filter((c) => !needle || [c.name, c.inCharge?.name ?? "", ...c.officers.map((o) => o.name), ...c.outlets.map((o) => o.name)].some((t) => t.toLowerCase().includes(needle)))
    .sort((a, b) => Number(!!a.inCharge) - Number(!!b.inCharge) || b.lateRequests - a.lateRequests || a.name.localeCompare(b.name));

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <label className="pa-search">
        {SEARCH_ICON}
        <input type="search" aria-label="Search client or HR officer" placeholder="Search client or HR officer" value={text} onChange={(e) => { setText(e.target.value); url.set({ q: e.target.value.trim() || undefined }); }} />
      </label>
      <div role="group" aria-label="Show" className="pa-pills">
        {QUICK.map((q) => <button key={q.key} type="button" className="pa-pill" aria-pressed={quick === q.key} onClick={() => setQuick(q.key)}>{q.label} {data ? counts[q.key] : ""}</button>)}
      </div>
      {live.status === "error" && !data ? <div className="pa-card"><p className="pa-empty">HR coverage could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !data ? (live.status === "empty" ? <div className="pa-card"><p className="pa-empty">No clients yet. They show here once Beeliv adds them.</p></div> : <Loading />)
        : rows.length === 0 ? <div className="pa-card"><p className="pa-empty">{clients.length === 0 ? "No clients yet. They show here once Beeliv adds them." : quick === "no-hr" && !needle ? "Every client has an HR officer." : quick === "late" && !needle ? "No late requests." : "No clients match."}</p></div>
        : (
          <div className="pa-card overflow-hidden">
            {rows.map((c) => {
              const href = `${LIST}/${c.clientId}`;
              const body = (
                <>
                  <AdminAvatar name={c.name} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block">{c.name}</span>
                    <span className="pa-sub block">{subLine(c)}</span>
                    {c.inCharge ? (
                      <span className="mt-2 flex items-center gap-2"><AdminAvatar name={c.inCharge.name} personId={c.inCharge.personId} size={24} /><span className="truncate text-[13.5px] font-semibold">{c.inCharge.name}</span></span>
                    ) : <span className="mt-2 flex"><span className="pa-chip ro"><span className="pa-dot" aria-hidden="true" />No HR in charge</span></span>}
                  </span>
                </>
              );
              return !c.inCharge && data.canAssign ? (
                <div key={c.clientId} role="link" tabIndex={0} className="pa-row cursor-pointer items-start! py-3!" onClick={() => router.push(href)} onKeyDown={(e) => { if (e.key === "Enter") router.push(href); }}>
                  {body}
                  <Link href={`${href}?assign=1`} onClick={(e) => e.stopPropagation()} className="pa-sbtn self-center">Assign</Link>
                </div>
              ) : <Link key={c.clientId} href={href} className="pa-row items-start! py-3!">{body}<span className="self-center">{CHEVRON}</span></Link>;
            })}
          </div>
        )}
      {data && !data.canAssign ? <p className="px-1 text-[13px] text-(--ap-muted)">Only the Head of Operations can assign HR officers.</p> : null}
    </div>
  );
}

export function PhoneCoverageClient({ clientId }: { clientId: string }) {
  const live = useHrCoverage(true);
  const client = live.data?.clients.find((c) => c.clientId === clientId) ?? null;
  if (live.status === "error" && !live.data) return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">This could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div></div>;
  if (!live.data) return <div className="pa pa-body"><Loading /></div>;
  if (!client) return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">We couldn&rsquo;t find this client in HR coverage.</p></div></div>;
  return <ClientBody key={client.clientId} client={client} coverage={live.data} />;
}

function ClientBody({ client, coverage }: { client: CoverageClient; coverage: HrCoverage }) {
  const router = useRouter();
  const params = useSearchParams();
  const canAssign = coverage.canAssign;
  const [assigning, setAssigning] = useState(canAssign && (params.get("assign") === "1" || !client.inCharge));
  const [personId, setPersonId] = useState("");
  const [allOutlets, setAllOutlets] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [makeInCharge, setMakeInCharge] = useState(true);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const officerName = coverage.officers.find((o) => o.personId === personId)?.name ?? "";
  const first = officerName.split(/\s+/)[0];
  const someoneElseInCharge = !!client.inCharge && client.inCharge.personId !== personId;
  const outletName = (id: string) => client.outlets.find((o) => o.outletId === id)?.name ?? "Outlet";
  const scopeText = (o: { allOutlets: boolean; outlets: string[] }) => (o.allOutlets || o.outlets.length === 0 ? "All outlets" : o.outlets.map(outletName).join(" · "));
  const valid = !!personId && (allOutlets || picked.length > 0);

  const choose = (id: string) => {
    setPersonId(id);
    setError(null);
    const current = client.officers.find((o) => o.personId === id);
    if (current && !current.allOutlets && current.outlets.length) { setAllOutlets(false); setPicked(current.outlets); } else { setAllOutlets(true); setPicked([]); }
  };
  async function submit() {
    if (!valid || busy) return;
    setBusy(true); setError(null);
    try {
      await assignHr({ clientId: client.clientId, personId, outletIds: allOutlets ? null : picked, inCharge: makeInCharge, replace: makeInCharge && someoneElseInCharge && replace });
      toast.add({ title: `${officerName} now covers ${client.name}`, type: "success" });
      router.push(LIST);
    } catch (e) { setError(explainCaught(e, "That could not be saved. Nothing was changed.", "records")); } finally { setBusy(false); }
  }
  async function remove(o: { personId: string; name: string }) {
    const ok = await confirmAction({ tone: "danger", title: `Remove ${o.name} from ${client.name}?`, description: `${o.name.split(/\s+/)[0]} stops seeing ${client.name}'s requests, leave and attendance.`, points: client.inCharge?.personId === o.personId ? [`${client.name} will have no HR in charge until you assign someone.`] : undefined, confirmLabel: "Remove" });
    if (!ok) return;
    setBusy(true); setError(null);
    try { await unassignHr(client.clientId, o.personId); toast.add({ title: `${o.name} removed from ${client.name}`, type: "success" }); router.push(LIST); }
    catch (e) { setError(explainCaught(e, "That could not be saved. Nothing was changed.", "records")); } finally { setBusy(false); }
  }
  const inChargeRow = client.inCharge ? client.officers.find((o) => o.personId === client.inCharge?.personId) ?? { personId: client.inCharge.personId, name: client.inCharge.name, allOutlets: true, outlets: [] } : null;
  const others = client.officers.filter((o) => o.personId !== client.inCharge?.personId);
  const officerRow = (o: { personId: string; name: string; allOutlets: boolean; outlets: string[] }, note?: string) => (
    <div key={o.personId} className="pa-row">
      <AdminAvatar name={o.name} personId={o.personId} size={40} />
      <span className="min-w-0 flex-1"><span className="pa-nm block">{o.name}</span><span className="pa-sub block">{scopeText(o)}{note ? ` · ${note}` : ""}</span></span>
      {canAssign ? <button type="button" disabled={busy} onClick={() => void remove(o)} className="flex-none rounded-full px-3 py-2 text-[13.5px] font-bold text-(--ap-rose)">Remove</button> : null}
    </div>
  );

  return (
    <div className="pa pa-body" style={{ gap: 12, paddingBottom: assigning || canAssign ? 96 : undefined }}>
      <div className="pa-card flex items-center gap-3 p-3.5">
        <AdminAvatar name={client.name} size={52} />
        <span className="min-w-0 flex-1"><span className="pa-nm block text-[17px]! leading-tight">{client.name}</span><span className="pa-sub mt-0.5 block whitespace-normal! leading-snug">{plural(client.outlets.length, "outlet")} · {client.staff} staff</span></span>
        {client.inCharge ? null : <span className="pa-chip ro flex-none"><span className="pa-dot" aria-hidden="true" />No HR</span>}
      </div>
      {error ? <p role="alert" className="m-0 rounded-2xl bg-(--ap-rose-bg) px-4 py-3 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}

      {!assigning ? (
        <>
          <p className="pa-cap" style={{ marginBottom: -6 }}>HR in charge</p>
          <div className="pa-card">{inChargeRow ? officerRow(inChargeRow, client.inCharge?.since ? `since ${formatDate(client.inCharge.since)}` : undefined) : <p className="pa-empty">Nobody yet.</p>}</div>
          <p className="pa-cap" style={{ marginBottom: -6 }}>Also covering</p>
          <div className="pa-card">{others.length ? others.map((o) => officerRow(o)) : <p className="pa-empty">Nobody else.</p>}</div>
          <div className="pa-card">
            <Link href={clientRequestsHref(client.name)} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block">Requests</span><span className="pa-sub block">{client.lateRequests > 0 ? `${plural(client.lateRequests, "request")} waiting over 4 hours` : client.openRequests > 0 ? `${client.openRequests} open, none late` : "Nothing waiting"}</span></span>{CHEVRON}</Link>
            <Link href={`/admin/clients/${client.clientId}`} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block">Client details</span><span className="pa-sub block">{client.outlets.map((o) => o.name).join(" · ") || "No outlets yet"}</span></span>{CHEVRON}</Link>
          </div>
          {canAssign ? <div className="pa-foot pa-foot-bare"><button type="button" className="pa-pbtn" onClick={() => setAssigning(true)}>{client.inCharge ? "Change HR" : "Assign HR"}</button></div> : null}
        </>
      ) : (
        <>
          <p className="pa-cap" style={{ marginBottom: -6 }}>Choose an HR officer</p>
          <div className="pa-card" role="radiogroup" aria-label="HR officer">
            {coverage.officers.length ? coverage.officers.map((o) => (
              <button key={o.personId} type="button" role="radio" aria-checked={personId === o.personId} onClick={() => choose(o.personId)} className="pa-row w-full text-left">
                <AdminAvatar name={o.name} personId={o.personId} size={40} />
                <span className="min-w-0 flex-1"><span className="pa-nm block">{o.name}</span><span className="pa-sub block">{o.clients ? plural(o.clients, "client") : "No clients yet"}</span></span>
                <span aria-hidden="true" className={`flex size-6 flex-none items-center justify-center rounded-full border-2 ${personId === o.personId ? "border-(--admin-primary) bg-(--admin-primary) text-white" : "border-(--ap-line)"}`}>{personId === o.personId ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : null}</span>
              </button>
            )) : <p className="pa-empty">There are no active HR Officers yet. Invite one in Team &amp; Access first.</p>}
          </div>
          {personId ? (
            <>
              <p className="pa-cap" style={{ marginBottom: -6 }}>Which outlets</p>
              <div className="pa-card" role="radiogroup" aria-label="Which outlets">
                <button type="button" role="radio" aria-checked={allOutlets} onClick={() => setAllOutlets(true)} className="pa-row w-full text-left"><span className="min-w-0 flex-1"><span className="pa-nm block">All outlets</span><span className="pa-sub block">{first} handles every {client.name} outlet</span></span><Dot on={allOutlets} /></button>
                {client.outlets.length > 1 ? <button type="button" role="radio" aria-checked={!allOutlets} onClick={() => setAllOutlets(false)} className="pa-row w-full text-left"><span className="min-w-0 flex-1"><span className="pa-nm block">Choose outlets</span><span className="pa-sub block">Only the outlets you tick</span></span><Dot on={!allOutlets} /></button> : null}
                {!allOutlets ? client.outlets.map((o) => (
                  <label key={o.outletId} className="pa-row cursor-pointer pl-8!"><input type="checkbox" className="size-5 accent-(--admin-primary)" checked={picked.includes(o.outletId)} onChange={() => setPicked((p) => (p.includes(o.outletId) ? p.filter((x) => x !== o.outletId) : [...p, o.outletId]))} /><span className="pa-nm flex-1">{o.name}</span></label>
                )) : null}
              </div>
              <div className="pa-card">
                <label className="pa-row cursor-pointer items-start! py-3!"><input type="checkbox" className="mt-1 size-5 flex-none accent-(--admin-primary)" checked={makeInCharge} onChange={(e) => setMakeInCharge(e.target.checked)} /><span className="min-w-0 flex-1"><span className="pa-nm block">Make HR in charge</span><span className="pa-sub mt-0.5 block whitespace-normal! leading-snug">The client&apos;s named HR contact in the Client app and emails.</span></span></label>
                {makeInCharge && someoneElseInCharge ? <label className="pa-row cursor-pointer items-start! py-3!"><input type="checkbox" className="mt-1 size-5 flex-none accent-(--admin-primary)" checked={replace} onChange={(e) => setReplace(e.target.checked)} /><span className="min-w-0 flex-1"><span className="pa-nm block">Replace {client.inCharge?.name}</span><span className="pa-sub mt-0.5 block whitespace-normal! leading-snug">They stop covering {client.name}.</span></span></label> : null}
              </div>
            </>
          ) : null}
          <div className="pa-foot pa-foot-bare">
            <button type="button" className="pa-pbtn" disabled={!valid || busy} onClick={() => void submit()}>{busy ? "Assigning..." : personId ? `Assign ${first}` : "Choose an HR officer"}</button>
          </div>
        </>
      )}
    </div>
  );
}

function Dot({ on }: { on: boolean }) {
  return <span aria-hidden="true" className={`size-6 flex-none rounded-full border-2 ${on ? "border-[7px] border-(--admin-primary)" : "border-(--ap-line)"}`} />;
}
