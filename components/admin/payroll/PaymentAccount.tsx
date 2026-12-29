"use client";

/**
 * Admin Payroll -> "Payment account" (docs/contracts/payroll-account-cancel.sql): the one Beeliv account clients pay into.
 * Everyone with payroll access sees it; only the Head of Operations (canEdit) gets "Edit" / "Add account".
 * Live reads payroll_admin_settings; the prototype reads the sample account (lib/admin/payroll/mock.ts).
 */
import { useState } from "react";
import { Pencil, Plus } from "@/components/applicant/icons";
import { Wallet } from "@/components/client/icons";
import { toast } from "@/components/ui/toast";
import { payrollSettings, savePayrollSettings, usePayrollLoad } from "@/lib/admin/payroll/live";
import type { PayrollSettings } from "@/lib/admin/payroll/types";
import { explainCaught } from "@/lib/shared/error-messages";
import { Drawer, FIELD_LABEL } from "./parts";
import { PhoneBeelivFee } from "./FeeSettings";

export function PaymentAccountCard() {
  const live = usePayrollLoad(payrollSettings, "payroll-settings");
  const [saved, setSaved] = useState<PayrollSettings | null>(null);
  const [editing, setEditing] = useState(false);
  const s = saved ?? live.data;

  if (live.status === "loading" && !s) return <div className="ap-shimmer mt-5 h-[76px] rounded-2xl" role="status" aria-label="Loading payment account" />;
  // Restricted / failed: say so quietly; the rest of the page still works.
  if (!s) {
    return (
      <div className="ap-card mt-5 flex items-center gap-3 rounded-2xl px-4 py-3 text-[14px] text-(--ap-muted)">
        <Wallet className="size-5 shrink-0" aria-hidden="true" />
        <span className="flex-1">{live.status === "restricted" ? "The payment account isn't available to your account." : "We could not load the payment account."}</span>
        {live.status === "error" ? (
          <button type="button" onClick={live.retry} className="font-bold text-(--ap-violet)">
            Try again
          </button>
        ) : null}
      </div>
    );
  }

  const set = !!s.accountNumber;
  return (
    <>
      <section id="account" aria-label="Payment account" className="ap-card mt-5 flex scroll-mt-24 items-center gap-3.5 rounded-2xl px-4 py-3 max-[620px]:flex-wrap">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--ap-tint-soft) text-(--ap-violet)">
          <Wallet className="size-5" />
        </span>
        <div className="min-w-0 flex-1 leading-snug">
          <span className="block text-[13px] font-semibold text-(--ap-muted)">Payment account</span>
          {set ? (
            <>
              <b className="block truncate text-[15px] text-(--ap-ink)">
                {s.bankName} · {s.accountName} · <span className="tabular-nums">{s.accountNumber}</span>
              </b>
              <span className="block text-[12.5px] text-(--ap-muted)">Clients pay into this account.</span>
            </>
          ) : (
            <>
              <b className="block text-[15px] text-(--ap-ink)">No payment account set yet</b>
              {!s.canEdit ? <span className="block text-[12.5px] text-(--ap-muted)">Ask the Head of Operations to add it.</span> : null}
            </>
          )}
        </div>
        {s.canEdit ? (
          <button type="button" onClick={() => setEditing(true)} className="ap-btn ap-btn-s ap-btn-sm shrink-0">
            {set ? <Pencil className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            {set ? "Edit" : "Add account"}
          </button>
        ) : null}
      </section>
      {editing ? (
        <AccountSheet
          s={s}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            setSaved(next);
            setEditing(false);
          }}
        />
      ) : null}
    </>
  );
}

export function AccountSheet({ s, onClose, onSaved, asPage = false }: { s: PayrollSettings; onClose: () => void; onSaved: (s: PayrollSettings) => void; asPage?: boolean }) {
  const [bank, setBank] = useState(s.bankName ?? "");
  const [name, setName] = useState(s.accountName ?? "");
  const [number, setNumber] = useState(s.accountNumber ?? "");
  const [note, setNote] = useState(s.note ?? "");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problems = [
    (bank.trim().length < 2 || bank.trim().length > 80) && "Enter the bank name.",
    (name.trim().length < 2 || name.trim().length > 120) && "Enter the account name.",
    !/^[0-9]{10}$/.test(number) && "The account number must be exactly 10 digits.",
    note.length > 300 && "Keep the note to 300 characters.",
  ].filter((x): x is string => !!x);

  async function save() {
    setTried(true);
    setError(null);
    if (problems.length) return;
    setBusy(true);
    try {
      const next = await savePayrollSettings({ bankName: bank.trim(), accountName: name.trim(), accountNumber: number, note: note.trim() || null });
      toast.add({ title: "Payment account saved", description: "Clients see it on every pay period.", type: "success" });
      onSaved(next);
    } catch (e) {
      setError(explainCaught(e, "The payment account could not be saved. Nothing was changed."));
    } finally {
      setBusy(false);
    }
  }

  const fields = (
    <>
      <label className={`${FIELD_LABEL} mt-0!`} htmlFor="pa-bank">Bank name</label>
      <input id="pa-bank" className="ap-input w-full" value={bank} maxLength={80} onChange={(e) => setBank(e.target.value)} autoComplete="off" />
      <label className={FIELD_LABEL} htmlFor="pa-name">Account name</label>
      <input id="pa-name" className="ap-input w-full" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <label className={FIELD_LABEL} htmlFor="pa-number">Account number</label>
      <input id="pa-number" className="ap-input w-full tabular-nums" value={number} inputMode="numeric" maxLength={10} placeholder="10 digits" onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))} autoComplete="off" />
      <label className={FIELD_LABEL} htmlFor="pa-note">
        Note <span className="font-normal text-(--ap-muted)">(optional)</span>
      </label>
      <textarea id="pa-note" className="ap-input min-h-[88px] w-full py-2.5" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="E.g. use the pay period reference as the narration" />
      {tried && problems.length ? (
        <ul role="alert" className="mt-3 list-disc pl-5 text-[14px] font-semibold text-(--ap-rose)">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
    </>
  );
  // Stage 3 phone: its own page (form card, one main pill at the end).
  if (asPage) {
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <h1 className="pa-h1 text-[24px]!">{s.accountNumber ? "Edit payment account" : "Add payment account"}</h1>
        <div className="pa-card" style={{ padding: 16 }}>{fields}</div>
        <p className="pa-sub px-1 whitespace-normal!">Clients see this account on every pay period sent to them.</p>
        <button type="button" disabled={busy} onClick={save} className="pa-pbtn mt-1">{busy ? "Saving..." : "Save"}</button>
      </div>
    );
  }

  return (
    <Drawer
      title="Payment account"
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" disabled={busy} onClick={save} className="ap-btn ap-btn-p h-12 flex-1 text-[15px] font-semibold text-white!">
          {busy ? "Saving..." : "Save"}
        </button>
      }
    >
      <label className={`${FIELD_LABEL} mt-0!`} htmlFor="pa-bank">Bank name</label>
      <input id="pa-bank" className="ap-input w-full" value={bank} maxLength={80} onChange={(e) => setBank(e.target.value)} autoComplete="off" />
      <label className={FIELD_LABEL} htmlFor="pa-name">Account name</label>
      <input id="pa-name" className="ap-input w-full" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <label className={FIELD_LABEL} htmlFor="pa-number">Account number</label>
      <input
        id="pa-number"
        className="ap-input w-full tabular-nums"
        value={number}
        inputMode="numeric"
        maxLength={10}
        placeholder="10 digits"
        onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
        autoComplete="off"
      />
      <label className={FIELD_LABEL} htmlFor="pa-note">
        Note <span className="font-normal text-(--ap-muted)">(optional)</span>
      </label>
      <textarea id="pa-note" className="ap-input min-h-[88px] w-full py-2.5" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="E.g. use the pay period reference as the narration" />
      <p className="mt-3 text-[12.5px] text-(--ap-muted)">Clients see this account on every pay period sent to them.</p>
      {tried && problems.length ? (
        <ul role="alert" className="mt-3 list-disc pl-5 text-[14px] font-semibold text-(--ap-rose)">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">
          {error}
        </p>
      ) : null}
    </Drawer>
  );
}

/**
 * Stage 3 phone "Payment account" page (sheet PA_PayAccount): Bank / Account name / Account number rows, one line,
 * one main pill. Editing opens its own page (?view=account-edit), handled by the caller.
 */
export function PhonePaymentAccount({ editing, onEdit, onDone }: { editing: boolean; onEdit: () => void; onDone: () => void }) {
  const live = usePayrollLoad(payrollSettings, "payroll-settings");
  const [saved, setSaved] = useState<PayrollSettings | null>(null);
  const s = saved ?? live.data;
  if (live.status === "loading" && !s) return <div className="ap-shimmer h-[180px] rounded-[20px]" role="status" aria-label="Loading payment account" />;
  if (!s) {
    return (
      <div className="pa-card">
        <p className="pa-empty">{live.status === "restricted" ? "The payment account isn't available to your account." : "We could not load the payment account."}</p>
        {live.status === "error" ? <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div> : null}
      </div>
    );
  }
  if (editing && s.canEdit) return <AccountSheet asPage s={s} onClose={onDone} onSaved={(next) => { setSaved(next); onDone(); }} />;
  const rows: [string, string][] = [
    ["Bank", s.bankName || "Not added yet"],
    ["Account name", s.accountName || "—"],
    ["Account number", s.accountNumber || "—"],
  ];
  if (s.note) rows.push(["Note", s.note]);
  return (
    <div className="flex flex-col gap-3">
      <div className="pa-card overflow-hidden">
        {rows.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b className="tabular-nums">{v}</b></div>)}
      </div>
      <p className="pa-sub px-1 whitespace-normal!">{s.accountNumber ? "Clients see this account on their payroll page." : s.canEdit ? "Clients see this account on their payroll page once it is added." : "Ask the Head of Operations to add it."}</p>
      {s.canEdit ? <button type="button" className="pa-pbtn mt-1" onClick={onEdit}>{s.accountNumber ? "Edit account" : "Add account"}</button> : null}
      <PhoneBeelivFee />
    </div>
  );
}
