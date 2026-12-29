"use client";

/**
 * Admin Payroll -> Beeliv fee (design board DK_PayFees / PA_PayFees, lead 2026-12-29): Beeliv's own fee %, entered by
 * Beeliv in the same place as the payment account, plus an optional own fee per client. Every new pay period starts
 * with it (client fee first, else Beeliv's fee) and it can still be changed inside the period. Everyone with payroll
 * access sees it; only the HR Manager and Head of Operations (canEdit) change it. Live: payroll_fee_* (payroll_ledger_2).
 */
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { loadFees, parsePercent, percentText, saveClientFee, saveDefaultFee, type FeeSettings } from "@/lib/admin/payroll/ledger";
import { payrollSettings, usePayrollLoad } from "@/lib/admin/payroll/live";
import type { PayrollSettings } from "@/lib/admin/payroll/types";
import { DetailBack } from "@/components/admin/detail/DetailKit";
import { FieldError, Sheet, SHEET_BTN } from "@/components/admin/workforce/parts";
import { ClientAvatar } from "@/components/client/ClientAvatar";
import { AccountSheet } from "./PaymentAccount";
const PAYROLL_HREF = "/admin/clients/payroll";
import { explainCaught } from "@/lib/shared/error-messages";
import { Drawer, FIELD_LABEL } from "./parts";

const NOTE = "Taken from staff pay after deductions. Every new pay period starts with it, and you can still change it inside the period.";

function PercentInput({ id, value, onChange, invalid }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean }) {
  return (
    <div className="relative w-full">
      <input id={id} inputMode="decimal" autoComplete="off" aria-invalid={invalid || undefined} className={`ap-input pr-9! text-right font-bold tabular-nums ${invalid ? "border-(--ap-rose)!" : ""}`} placeholder="0" value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, "").slice(0, 6))} />
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[15px] font-bold text-(--ap-muted)">%</span>
    </div>
  );
}

function useFees() {
  const live = usePayrollLoad(loadFees, "payroll-fees");
  const [saved, setSaved] = useState<FeeSettings | null>(null);
  return { fees: saved ?? live.data, status: live.status, retry: live.retry, setSaved };
}

/** Phone (PA_PayAccount): a Beeliv fee card under the account rows. */
export function PhoneBeelivFee() {
  const { fees, status, retry, setSaved } = useFees();
  const [open, setOpen] = useState<null | "fee" | "clients">(null);
  if (status === "loading" && !fees) return <div className="ap-shimmer h-[120px] rounded-[20px]" role="status" aria-label="Loading Beeliv fee" />;
  if (!fees) {
    if (status === "restricted") return null;
    return (
      <div className="pa-card">
        <p className="pa-empty">We could not load the Beeliv fee.</p>
        <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={retry}>Try again</button></div>
      </div>
    );
  }
  const own = fees.clients.filter((c) => c.fee !== null).length;
  return (
    <>
      <div className="pa-card mt-3 overflow-hidden">
        <div className="pa-kv"><span>Beeliv fee</span><b className={fees.defaultFee === null ? "text-(--ap-muted)" : "tabular-nums"}>{fees.defaultFee === null ? "Not added yet" : percentText(fees.defaultFee)}</b></div>
        <button type="button" onClick={() => setOpen("clients")} className="pa-kv w-full text-left"><span>Client fees</span><b>{own ? `${own} own` : "All use your fee"}</b></button>
      </div>
      <p className="pa-sub px-1 whitespace-normal!">{NOTE}{fees.canEdit ? "" : " The HR Manager and Head of Operations can change it."}</p>
      {fees.canEdit ? <button type="button" className="pa-gbtn mt-1 w-full" onClick={() => setOpen("fee")}>{fees.defaultFee === null ? "Add fee" : "Edit fee"}</button> : null}
      {open === "fee" ? <DefaultFeeSheet fees={fees} onClose={() => setOpen(null)} onSaved={(f) => { setSaved(f); setOpen(null); }} /> : null}
      {open === "clients" ? <ClientFeesSheet fees={fees} onClose={() => setOpen(null)} onSaved={setSaved} /> : null}
    </>
  );
}

function DefaultFeeSheet({ fees, onClose, onSaved }: { fees: FeeSettings; onClose: () => void; onSaved: (f: FeeSettings) => void }) {
  const [val, setVal] = useState(fees.defaultFee === null ? "" : String(fees.defaultFee));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = parsePercent(val);
  async function save() {
    setTried(true);
    setError(null);
    if (p === null) return;
    setBusy(true);
    try {
      const next = await saveDefaultFee(p);
      toast.add({ title: "Beeliv fee saved", description: `New pay periods start at ${percentText(p)}.`, type: "success" });
      onSaved(next);
    } catch (e) {
      setError(explainCaught(e, "The fee could not be saved. Nothing was changed."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer title={fees.defaultFee === null ? "Add Beeliv fee" : "Edit Beeliv fee"} onClose={onClose} busy={busy}
      footer={<button type="button" disabled={busy} onClick={save} className="ap-btn ap-btn-p h-12 flex-1 text-[15px] font-semibold text-white!">{busy ? "Saving..." : fees.defaultFee === null ? "Add fee" : "Save fee"}</button>}>
      <p className="m-0 text-[14px] text-(--ap-ink-2)">Your fee for every client, unless a client has its own. Pay periods already made keep their fee. You can edit it any time.</p>
      <label className={FIELD_LABEL} htmlFor="fee-default">Fee</label>
      <PercentInput id="fee-default" value={val} onChange={setVal} invalid={tried && p === null} />
      {tried && p === null ? <p role="alert" className="mt-2 text-[14px] font-semibold text-(--ap-rose)">Enter a fee from 0 to 100%.</p> : null}
      {error ? <p role="alert" className="mt-2 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
    </Drawer>
  );
}

function ClientFeesSheet({ fees, onClose, onSaved }: { fees: FeeSettings; onClose: () => void; onSaved: (f: FeeSettings) => void }) {
  const [list, setList] = useState(fees);
  const [editing, setEditing] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const client = list.clients.find((c) => c.clientId === editing) ?? null;
  const p = parsePercent(val);
  const yours = list.defaultFee === null ? "your fee (not added yet)" : `your fee (${percentText(list.defaultFee)})`;

  function start(id: string) {
    const c = list.clients.find((x) => x.clientId === id);
    setEditing(id);
    setOwn(c?.fee !== null && c?.fee !== undefined);
    setVal(c?.fee === null || c?.fee === undefined ? "" : String(c.fee));
    setTried(false);
    setError(null);
  }
  async function save() {
    if (!client) return;
    setTried(true);
    setError(null);
    if (own && p === null) return;
    setBusy(true);
    try {
      const next = await saveClientFee(client.clientId, own ? p : null);
      toast.add({ title: "Client fee saved", description: own && p !== null ? `${client.name}: ${percentText(p)}` : `${client.name} uses ${yours}.`, type: "success" });
      setList(next);
      onSaved(next);
      setEditing(null);
    } catch (e) {
      setError(explainCaught(e, "The fee could not be saved. Nothing was changed."));
    } finally {
      setBusy(false);
    }
  }

  if (client) {
    return (
      <Drawer title={`${client.name} fee`} onClose={() => setEditing(null)} busy={busy}
        footer={<button type="button" disabled={busy} onClick={save} className="ap-btn ap-btn-p h-12 flex-1 text-[15px] font-semibold text-white!">{busy ? "Saving..." : "Save"}</button>}>
        <div role="radiogroup" aria-label="Fee" className="grid grid-cols-2 gap-1 rounded-xl bg-(--ap-line-2) p-1">
          {([[false, "Use your fee"], [true, "Own fee"]] as const).map(([k, label]) => (
            <button key={label} type="button" role="radio" aria-checked={own === k} onClick={() => setOwn(k)} className={`h-10 rounded-lg text-[14px] font-bold ${own === k ? "bg-(--ap-surface) text-(--ap-ink) shadow-sm" : "text-(--ap-muted)"}`}>{label}</button>
          ))}
        </div>
        {own ? (
          <>
            <label className={FIELD_LABEL} htmlFor="fee-client">Fee</label>
            <PercentInput id="fee-client" value={val} onChange={setVal} invalid={tried && p === null} />
            {tried && p === null ? <p role="alert" className="mt-2 text-[14px] font-semibold text-(--ap-rose)">Enter a fee from 0 to 100%.</p> : null}
          </>
        ) : null}
        <p className="mt-3 text-[13.5px] text-(--ap-muted)">{own ? `Only ${client.name}'s new pay periods use this fee.` : `${client.name} uses ${yours}.`}</p>
        {error ? <p role="alert" className="mt-2 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
      </Drawer>
    );
  }
  return (
    <Drawer title="Client fees" onClose={onClose}>
      <p className="m-0 text-[14px] text-(--ap-ink-2)">Only if a client pays a different fee. Everyone else uses {yours}.</p>
      {list.clients.length === 0 ? <p className="mt-3 text-[14px] text-(--ap-muted)">No clients yet.</p> : (
        <ul className="m-0 mt-3 flex list-none flex-col p-0">
          {list.clients.map((c) => (
            <li key={c.clientId} className="flex items-center gap-3 border-t border-(--ap-line-2) py-2.5 first:border-t-0">
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block truncate text-[14.5px] text-(--ap-ink)">{c.name}</b>
                <span className="block truncate text-[12.5px] text-(--ap-muted)">{c.fee === null ? "Uses your fee" : "Own fee"}</span>
              </span>
              <b className={`shrink-0 tabular-nums ${c.fee === null ? "text-(--ap-muted)" : "text-(--ap-ink)"}`}>{c.fee === null ? (list.defaultFee === null ? "—" : percentText(list.defaultFee)) : percentText(c.fee)}</b>
              {list.canEdit ? <button type="button" onClick={() => start(c.clientId)} className="shrink-0 text-[13.5px] font-bold text-(--ap-violet)">Change</button> : null}
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

/* ======================================================================
 * Desktop page "Payment account and fee" (design board DK_PayFees): the account and Beeliv's fee side by side, then
 * the client fees list. Fee pop-ups are centred, as on the board.
 * ====================================================================== */
export function PayFeesPage() {
  const account = usePayrollLoad(payrollSettings, "payroll-settings");
  const [savedAccount, setSavedAccount] = useState<PayrollSettings | null>(null);
  const { fees, status, retry, setSaved } = useFees();
  const [open, setOpen] = useState<null | "account" | "fee" | { client: string }>(null);
  const acc = savedAccount ?? account.data;
  const yours = fees?.defaultFee === null || fees?.defaultFee === undefined ? null : fees.defaultFee;

  return (
    <div className="flex flex-col gap-6">
      <DetailBack href={PAYROLL_HREF} label="Payroll" />
      <h1 className="ap-serif m-0 text-[32px] leading-[1.15] font-semibold tracking-[-.01em]">Payment account and fee</h1>
      <div className="grid grid-cols-2 gap-[22px] max-[900px]:grid-cols-1">
        <section aria-label="Payment account" className="ap-card flex flex-col rounded-[20px] px-6 py-[22px]">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <h2 className="m-0 text-[17px] font-bold">Payment account</h2>
            {acc?.canEdit ? <button type="button" onClick={() => setOpen("account")} className="ap-btn ap-btn-s h-10 px-4 text-[14px] font-bold">{acc.accountNumber ? "Edit account" : "Add account"}</button> : null}
          </div>
          {account.status === "loading" && !acc ? <div className="ap-shimmer h-[130px] rounded-xl" role="status" aria-label="Loading payment account" /> : !acc ? (
            <p className="text-[14px] text-(--ap-muted)">{account.status === "restricted" ? "The payment account isn't available to your account." : <>We could not load the payment account. <button type="button" onClick={account.retry} className="font-bold text-(--ap-violet)">Try again</button></>}</p>
          ) : (
            <>
              {([["Bank", acc.bankName || "Not added yet"], ["Account name", acc.accountName || "—"], ["Account number", acc.accountNumber || "—"], ...(acc.note ? [["Note", acc.note]] : [])] as [string, string][]).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 border-t border-(--ap-line-2) py-2.5 text-[14.5px]"><span className="text-(--ap-muted)">{k}</span><b className="min-w-0 truncate text-right tabular-nums">{v}</b></div>
              ))}
              <p className="mt-2.5 mb-0 text-[13.5px] text-(--ap-muted)">Clients see this account on their payroll page. Only the Head of Ops can change it.</p>
            </>
          )}
        </section>
        <section aria-label="Beeliv fee" className="ap-card flex flex-col gap-2 rounded-[20px] px-6 py-[22px]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-[17px] font-bold">Beeliv fee</h2>
            {fees?.canEdit ? <button type="button" onClick={() => setOpen("fee")} className="ap-btn ap-btn-s h-10 px-4 text-[14px] font-bold">{yours === null ? "Add fee" : "Edit fee"}</button> : null}
          </div>
          {status === "loading" && !fees ? <div className="ap-shimmer h-[90px] rounded-xl" role="status" aria-label="Loading Beeliv fee" /> : !fees ? (
            <p className="text-[14px] text-(--ap-muted)">{status === "restricted" ? "The fee isn't available to your account." : <>We could not load the fee. <button type="button" onClick={retry} className="font-bold text-(--ap-violet)">Try again</button></>}</p>
          ) : (
            <>
              {yours === null ? <b className="text-[17px] text-(--ap-muted)">Not added yet</b> : <span className="text-[36px] leading-[1.1] font-extrabold tracking-[-.01em] tabular-nums">{percentText(yours)}</span>}
              <span className="text-[13.5px] text-(--ap-muted)">{NOTE} The HR Manager and Head of Ops can change it.</span>
            </>
          )}
        </section>
      </div>
      {fees ? (
        <section aria-label="Client fees" className="ap-card rounded-[20px]">
          <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-2.5"><h2 className="m-0 text-[17px] font-bold">Client fees</h2><span className="text-[13.5px] text-(--ap-muted)">Only if a client pays a different fee</span></div>
          {fees.clients.length === 0 ? <p className="border-t border-(--ap-line-2) px-6 py-5 text-[14px] text-(--ap-muted)">No clients yet.</p> : fees.clients.map((c) => (
            <div key={c.clientId} className="flex min-h-[72px] items-center gap-4 border-t border-(--ap-line-2) px-6 py-3.5">
              <ClientAvatar name={c.name} size={44} />
              <span className="min-w-0 flex-1 leading-snug"><b className="block truncate text-[15px]">{c.name}</b><span className="block text-[13.5px] text-(--ap-muted)">{c.fee === null ? "Uses your fee" : "Own fee"}</span></span>
              <b className={`text-[20px] tabular-nums ${c.fee === null ? "text-(--ap-muted)" : "text-(--ap-ink)"}`}>{c.fee !== null ? percentText(c.fee) : yours !== null ? percentText(yours) : "—"}</b>
              {fees.canEdit ? <button type="button" onClick={() => setOpen({ client: c.clientId })} className="px-0.5 py-1 text-[14px] font-bold text-(--ap-violet)">Change</button> : null}
            </div>
          ))}
        </section>
      ) : null}

      {open === "account" && acc ? <AccountSheet s={acc} onClose={() => setOpen(null)} onSaved={(n) => { setSavedAccount(n); setOpen(null); }} /> : null}
      {open === "fee" && fees ? <FeeModal fees={fees} onClose={() => setOpen(null)} onSaved={(f) => { setSaved(f); setOpen(null); }} /> : null}
      {open && typeof open === "object" && fees ? <ClientFeeModal fees={fees} clientId={open.client} onClose={() => setOpen(null)} onSaved={(f) => { setSaved(f); setOpen(null); }} /> : null}
    </div>
  );
}

function FeeModal({ fees, onClose, onSaved }: { fees: FeeSettings; onClose: () => void; onSaved: (f: FeeSettings) => void }) {
  const [val, setVal] = useState(fees.defaultFee === null ? "" : String(fees.defaultFee));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = parsePercent(val);
  async function save() {
    setTried(true);
    setError(null);
    if (p === null) return;
    setBusy(true);
    try {
      const next = await saveDefaultFee(p);
      toast.add({ title: "Beeliv fee saved", description: `New pay periods start at ${percentText(p)}.`, type: "success" });
      onSaved(next);
    } catch (e) {
      setError(explainCaught(e, "The fee could not be saved. Nothing was changed."));
      setBusy(false);
    }
  }
  const add = fees.defaultFee === null;
  return (
    <Sheet title={add ? "Add Beeliv fee" : "Edit Beeliv fee"} description="Your fee for every client, unless a client has its own. Pay periods already made keep their fee. You can edit it any time." busy={busy} onClose={onClose}
      footer={<><button type="button" onClick={onClose} disabled={busy} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Cancel</button><button type="button" onClick={() => void save()} disabled={busy} className={`ap-btn ap-btn-p ${SHEET_BTN} text-white!`}>{add ? "Add fee" : "Save fee"}</button></>}>
      <label className="mb-1.5 block text-[14.5px] font-bold text-(--ap-ink-2)" htmlFor="pf-fee">Fee</label>
      <PercentInput id="pf-fee" value={val} onChange={setVal} invalid={tried && p === null} />
      {tried && p === null ? <FieldError>Enter a fee from 0 to 100%.</FieldError> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Sheet>
  );
}

function ClientFeeModal({ fees, clientId, onClose, onSaved }: { fees: FeeSettings; clientId: string; onClose: () => void; onSaved: (f: FeeSettings) => void }) {
  const c = fees.clients.find((x) => x.clientId === clientId);
  const [own, setOwn] = useState(c?.fee !== null && c?.fee !== undefined);
  const [val, setVal] = useState(c?.fee === null || c?.fee === undefined ? "" : String(c.fee));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!c) return null;
  const p = parsePercent(val);
  const yours = fees.defaultFee === null ? "your fee (not added yet)" : `your fee (${percentText(fees.defaultFee)})`;
  async function save() {
    if (!c) return;
    setTried(true);
    setError(null);
    if (own && p === null) return;
    setBusy(true);
    try {
      const next = await saveClientFee(c.clientId, own ? p : null);
      toast.add({ title: "Client fee saved", type: "success" });
      onSaved(next);
    } catch (e) {
      setError(explainCaught(e, "The fee could not be saved. Nothing was changed."));
      setBusy(false);
    }
  }
  return (
    <Sheet title={`${c.name} fee`} busy={busy} onClose={onClose}
      footer={<><button type="button" onClick={onClose} disabled={busy} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Cancel</button><button type="button" onClick={() => void save()} disabled={busy} className={`ap-btn ap-btn-p ${SHEET_BTN} text-white!`}>Save</button></>}>
      <div role="radiogroup" aria-label="Fee" className="grid grid-cols-2 gap-1 rounded-[24px] bg-(--ap-line-2) p-1">
        {([[false, "Use your fee"], [true, "Own fee"]] as const).map(([k, label]) => (
          <button key={label} type="button" role="radio" aria-checked={own === k} onClick={() => setOwn(k)} className={`h-[42px] rounded-[21px] text-[15px] font-bold ${own === k ? "bg-(--ap-surface) text-(--ap-violet) shadow-sm" : "text-(--ap-ink-2)"}`}>{label}</button>
        ))}
      </div>
      {own ? (
        <>
          <label className="mt-4 mb-1.5 block text-[14.5px] font-bold text-(--ap-ink-2)" htmlFor="pf-cfee">Fee</label>
          <PercentInput id="pf-cfee" value={val} onChange={setVal} invalid={tried && p === null} />
          {tried && p === null ? <FieldError>Enter a fee from 0 to 100%.</FieldError> : null}
        </>
      ) : null}
      <p className="mt-3 mb-0 text-[13.5px] text-(--ap-muted)">{own ? `Only ${c.name}'s new pay periods use this fee.` : `${c.name} uses ${yours}.`}</p>
      {error ? <FieldError>{error}</FieldError> : null}
    </Sheet>
  );
}
