"use client";

/**
 * One client's HR coverage in the approved right-side panel (same drawer as Assignment details,
 * components/admin/staff/AssignmentsView.tsx): who is HR in charge, which other officers cover it, open / late requests,
 * and, for the Head of Operations only (canAssign), the Assign HR controls from the ops-home-v2 board.
 * Everyone else sees the same panel read-only. The database re-checks hr.assign on every write.
 */
import Link from "next/link";
import { clientRequestsHref } from "@/components/admin/clients/parts";
import { useEffect, useState } from "react";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { X } from "@/components/applicant/icons";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { StatusChip } from "@/components/client/StatusChip";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/applicant/time";
import { explainCaught } from "@/lib/shared/error-messages";
import { assignHr, unassignHr, type CoverageClient, type HrCoverage } from "@/lib/admin/ops/hr-coverage";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LABEL = "mb-1.5 text-[13px] font-bold tracking-wide text-(--ap-muted) uppercase";

export function requestsChip(c: CoverageClient) {
  if (c.lateRequests > 0) return <StatusChip tone="bad">{`${c.openRequests} · ${c.lateRequests} late`}</StatusChip>;
  if (c.openRequests > 0) return <StatusChip tone="plum">{c.openRequests}</StatusChip>;
  return <StatusChip tone="ok">0</StatusChip>;
}

export function ClientCoverageSheet({ client, coverage, startAssigning = false, onClose, page = false }: { client: CoverageClient; coverage: HrCoverage; startAssigning?: boolean; onClose: () => void; page?: boolean }) {
  const canAssign = coverage.canAssign;
  const [assigning, setAssigning] = useState(canAssign && (startAssigning || !client.inCharge));
  const [personId, setPersonId] = useState("");
  const [allOutlets, setAllOutlets] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [makeInCharge, setMakeInCharge] = useState(true);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (page) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy, page]);

  const officerName = coverage.officers.find((o) => o.personId === personId)?.name ?? "";
  const first = officerName.split(/\s+/)[0] || "They";
  const someoneElseInCharge = !!client.inCharge && client.inCharge.personId !== personId;
  const others = client.officers.filter((o) => o.personId !== client.inCharge?.personId);
  const outletName = (id: string) => client.outlets.find((o) => o.outletId === id)?.name ?? "Outlet";
  const scopeText = (o: { allOutlets: boolean; outlets: string[] }) => (o.allOutlets || o.outlets.length === 0 ? "All outlets" : o.outlets.map(outletName).join(" · "));

  // Choosing an officer who already covers this client starts from their current outlets.
  const choose = (id: string) => {
    setPersonId(id);
    setError(null);
    const current = client.officers.find((o) => o.personId === id);
    if (current && !current.allOutlets && current.outlets.length) {
      setAllOutlets(false);
      setPicked(current.outlets);
    } else {
      setAllOutlets(true);
      setPicked([]);
    }
  };
  const toggleOutlet = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const valid = !!personId && (allOutlets || picked.length > 0);
  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await assignHr({ clientId: client.clientId, personId, outletIds: allOutlets ? null : picked, inCharge: makeInCharge, replace: makeInCharge && someoneElseInCharge && replace });
      toast.add({ title: `${officerName} now covers ${client.name}`, type: "success" });
      onClose();
    } catch (e) {
      setError(explainCaught(e, "That could not be saved. Nothing was changed.", "records"));
    } finally {
      setBusy(false);
    }
  }
  async function remove(o: { personId: string; name: string }) {
    const ok = await confirmAction({
      tone: "danger",
      title: `Remove ${o.name} from ${client.name}?`,
      description: `${o.name.split(/\s+/)[0]} stops seeing ${client.name}'s requests, leave and attendance.`,
      points: client.inCharge?.personId === o.personId ? [`${client.name} will have no HR in charge until you assign someone.`] : undefined,
      confirmLabel: "Remove",
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await unassignHr(client.clientId, o.personId);
      toast.add({ title: `${o.name} removed from ${client.name}`, type: "success" });
      onClose();
    } catch (e) {
      setError(explainCaught(e, "That could not be saved. Nothing was changed.", "records"));
    } finally {
      setBusy(false);
    }
  }

  const emailOf = (id: string) => coverage.officers.find((x) => x.personId === id)?.email ?? "";
  const officerRow = (o: { personId: string; name: string; allOutlets: boolean; outlets: string[] }, note?: string) => (
    <li key={o.personId} className="flex items-center gap-3 border-t border-(--ap-line-2) py-2.5 first:border-t-0">
      <AdminAvatar name={o.name} size={34} />
      <div className="min-w-0 flex-1 leading-tight">
        <b className="block truncate text-[14px]">{o.name}</b>
        <span className="mt-0.5 block truncate text-[12.5px] text-(--ap-muted)">{scopeText(o)}{note ? ` · ${note}` : ""}</span>
        {emailOf(o.personId) ? <a href={`mailto:${emailOf(o.personId)}`} className="mt-0.5 block truncate text-[12.5px] font-semibold text-(--ap-violet) hover:underline">{emailOf(o.personId)}</a> : null}
      </div>
      {canAssign ? (
        <button type="button" disabled={busy} onClick={() => void remove(o)} className="shrink-0 rounded-lg px-2 py-1.5 text-[12.5px] font-bold text-(--ap-rose) hover:bg-(--ap-rose-bg) disabled:opacity-50">
          Remove from this client
        </button>
      ) : null}
    </li>
  );

  return (
    <div className={page ? "" : "fixed inset-0 z-50"} role={page ? undefined : "dialog"} aria-modal={page ? undefined : true} aria-label={assigning ? `Assign HR to ${client.name}` : `${client.name} HR coverage`}>
      {page ? null : <button type="button" aria-label="Close" onClick={() => !busy && onClose()} className="absolute inset-0 bg-black/40" />}
      <div className={page ? "ap-card flex flex-col overflow-hidden rounded-2xl" : "absolute inset-y-0 right-0 flex w-[min(430px,100vw)] flex-col bg-(--ap-surface) shadow-2xl max-[719px]:inset-x-0 max-[719px]:top-auto max-[719px]:max-h-[88dvh] max-[719px]:w-full max-[719px]:rounded-t-2xl max-[719px]:pb-[env(safe-area-inset-bottom,0px)]"}>
        <span className="mx-auto mt-2 hidden h-1 w-10 rounded-full bg-(--ap-line) max-[719px]:block" aria-hidden="true" />
        <div className="flex items-center justify-between border-b border-(--ap-line) px-5 py-3">
          <h2 className="m-0 text-[17px] font-extrabold">{assigning ? "Assign HR" : "HR coverage"}</h2>
          {page ? null : (
            <span className="flex items-center gap-1">
              <Link href={`/admin/ops/hr-coverage/${client.clientId}`} className="rounded-lg px-2.5 py-2 text-[13px] font-bold text-(--ap-violet) hover:bg-(--ap-line-2)">
                Open full page
              </Link>
              <button type="button" autoFocus onClick={() => !busy && onClose()} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-(--ap-line-2)" aria-label="Close">
                <X className="size-5" aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-col gap-5 px-5 py-4">
            <div className="flex items-center gap-3">
              <AdminAvatar name={client.name} size={42} />
              <div className="min-w-0 leading-tight">
                <b className="block truncate text-[16px]">{client.name}</b>
                <span className="mt-0.5 block text-[13px] text-(--ap-muted)">
                  {plural(client.outlets.length, "outlet")} · {client.staff} staff
                </span>
              </div>
              <Link href={`/admin/clients/${client.clientId}`} className="ml-auto shrink-0 text-[13px] font-bold text-(--ap-violet) hover:underline">
                View client
              </Link>
            </div>

            {error ? (
              <p role="alert" className="m-0 rounded-xl bg-(--ap-rose-bg) px-3.5 py-2.5 text-[14px] font-semibold text-(--ap-rose)">
                {error}
              </p>
            ) : null}

            {!assigning ? (
              <>
                <div>
                  <div className={LABEL}>HR in charge</div>
                  {client.inCharge ? (
                    <ul className="m-0 list-none p-0">
                      {officerRow(
                        client.officers.find((o) => o.personId === client.inCharge?.personId) ?? { personId: client.inCharge.personId, name: client.inCharge.name, allOutlets: true, outlets: [] },
                        client.inCharge.since ? `since ${formatDate(client.inCharge.since)}` : undefined,
                      )}
                    </ul>
                  ) : (
                    <StatusChip tone="warn">Not assigned</StatusChip>
                  )}
                </div>
                <div>
                  <div className={LABEL}>Other officers covering</div>
                  {others.length ? <ul className="m-0 list-none p-0">{others.map((o) => officerRow(o))}</ul> : <p className="m-0 text-[14px] text-(--ap-muted)">Nobody else.</p>}
                </div>
                <div>
                  <div className={LABEL}>Requests</div>
                  <div className="flex items-center gap-3 text-[14px]">
                    {requestsChip(client)}
                    <span className="text-(--ap-muted)">{client.lateRequests > 0 ? `${plural(client.lateRequests, "request")} waiting over 4 hours` : client.openRequests > 0 ? "Open, none late" : "Nothing waiting"}</span>
                  </div>
                  <Link href={clientRequestsHref(client.name)} className="mt-2 inline-block text-[13px] font-bold text-(--ap-violet)">
                    Open Inbox / Requests
                  </Link>
                </div>
                <div>
                  <div className={LABEL}>Outlets</div>
                  <p className="m-0 text-[14px] text-(--ap-ink-2)">{client.outlets.length ? client.outlets.map((o) => o.name).join(" · ") : "No outlets yet."}</p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="hr-officer" className="mb-1.5 block text-[13px] font-bold text-(--ap-ink-2)">HR officer</label>
                  {coverage.officers.length ? (
                    <SelectMenu id="hr-officer" value={personId} onChange={choose} placeholder="Choose an HR officer" label="HR officer" options={coverage.officers.map((o) => ({ value: o.personId, label: `${o.name} · ${plural(o.clients, "client")}` }))} />
                  ) : (
                    <p className="m-0 text-[14px] text-(--ap-muted)">There are no active HR Officers yet. Invite one in Team &amp; Access first.</p>
                  )}
                </div>
                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-1.5 text-[13px] font-bold text-(--ap-ink-2)">Which outlets</legend>
                  <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[14px] ${allOutlets ? "border-(--ap-violet) bg-(--ap-tint-soft)" : "border-(--ap-line)"}`}>
                    <input type="radio" name="hr-outlets" className="mt-1 accent-(--ap-violet)" checked={allOutlets} onChange={() => setAllOutlets(true)} />
                    <span className="min-w-0">
                      <b className="block font-semibold">All outlets</b>
                      <span className="text-[12.5px] text-(--ap-muted)">{personId ? `${first} handles every ${client.name} outlet` : `Every ${client.name} outlet`}</span>
                    </span>
                  </label>
                  <label className={`mt-2 flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[14px] ${!allOutlets ? "border-(--ap-violet) bg-(--ap-tint-soft)" : "border-(--ap-line)"}`}>
                    <input type="radio" name="hr-outlets" className="mt-1 accent-(--ap-violet)" checked={!allOutlets} disabled={client.outlets.length === 0} onChange={() => setAllOutlets(false)} />
                    <span className="min-w-0">
                      <b className="block font-semibold">Choose outlets</b>
                      <span className="text-[12.5px] text-(--ap-muted)">{client.outlets.map((o) => o.name).join(" · ") || "No outlets yet"}</span>
                    </span>
                  </label>
                  {!allOutlets ? (
                    <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 pl-2">
                      {client.outlets.map((o) => (
                        <li key={o.outletId}>
                          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[14px]">
                            <input type="checkbox" className="size-4 accent-(--ap-violet)" checked={picked.includes(o.outletId)} onChange={() => toggleOutlet(o.outletId)} />
                            {o.name}
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </fieldset>
                <div className="flex flex-col gap-2">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[14px]">
                    <input type="checkbox" className="mt-0.5 size-4 accent-(--ap-violet)" checked={makeInCharge} onChange={(e) => setMakeInCharge(e.target.checked)} />
                    <span>
                      <b className="block font-semibold">Make HR in charge</b>
                      <span className="text-[12.5px] text-(--ap-muted)">The client&apos;s named HR contact (shown in the Client app and emails).</span>
                    </span>
                  </label>
                  {makeInCharge && someoneElseInCharge && personId ? (
                    <label className="flex cursor-pointer items-start gap-2.5 text-[14px]">
                      <input type="checkbox" className="mt-0.5 size-4 accent-(--ap-violet)" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                      <span>
                        <b className="block font-semibold">Replace the current HR in charge</b>
                        <span className="text-[12.5px] text-(--ap-muted)">{client.inCharge?.name} stops covering {client.name}.</span>
                      </span>
                    </label>
                  ) : null}
                </div>
                <p className="m-0 text-[12.5px] leading-[1.5] text-(--ap-muted)">
                  {personId ? first : "The officer"} gets {client.name}&apos;s requests, leave and attendance in their workspace{makeInCharge ? ", and becomes the client's named HR contact" : ""}.
                </p>
              </>
            )}
          </div>
        </div>
        <div className="flex gap-2.5 border-t border-(--ap-line) px-5 py-3">
          {assigning ? (
            <>
              <button type="button" disabled={busy} onClick={() => (client.inCharge || !canAssign ? setAssigning(false) : onClose())} className="ap-btn ap-btn-o h-11 flex-1">
                Cancel
              </button>
              <button type="button" disabled={!valid || busy} onClick={() => void submit()} className="ap-btn ap-btn-p h-11 flex-1 text-white! disabled:opacity-50">
                {busy ? "Assigning..." : "Assign"}
              </button>
            </>
          ) : canAssign ? (
            <>
              <button type="button" onClick={onClose} className="ap-btn ap-btn-o h-11 flex-1">
                Close
              </button>
              <button type="button" onClick={() => setAssigning(true)} className="ap-btn ap-btn-p h-11 flex-1 text-white!">
                {client.inCharge ? "Change" : "Assign HR"}
              </button>
            </>
          ) : (
            <button type="button" onClick={onClose} className="ap-btn ap-btn-o h-11 flex-1">
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
