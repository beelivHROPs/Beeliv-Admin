"use client";

/**
 * Staff record -> Payroll tab, top: monthly salary (with history) and allowances / deductions recorded any time
 * (lib/admin/payroll/ledger.ts). The next pay period picks up the salary and every pending entry; applied entries are
 * locked to their period and a mistake is reversed, never edited or deleted. Live: payroll_ledger_2. Hidden when the
 * viewer has no payroll access or the person isn't placed at a client they look after.
 */
import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { DatePicker } from "@/components/applicant/form-fields";
import { DCard, Pill } from "@/components/admin/staff/detail-kit";
import { FieldError, Sheet, SHEET_BTN } from "@/components/admin/workforce/parts";
import { toast } from "@/components/ui/toast";
import { addEntry, koboToNaira, nairaToKobo, pendingTotals, reverseEntry, setSalary, useStaffPay, type LedgerEntry, type LedgerKind, type StaffPay } from "@/lib/admin/payroll/ledger";
import { explainCaught } from "@/lib/shared/error-messages";
import { formatNaira } from "@/lib/admin/payroll/types";
import { MoneyInput } from "./PayrollSheets";

const naira = (k: number) => formatNaira(koboToNaira(k));
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const today = () => new Date().toISOString().slice(0, 10);
const LABEL = "mb-1.5 block text-[14px] font-bold text-(--ap-ink)";

export function StaffPayLedger({ staffId }: { staffId: string }) {
  const state = useStaffPay(staffId);
  const [sheet, setSheet] = useState<null | "salary" | "entry" | { reverse: LedgerEntry }>(null);
  if (state.status === "hidden") return null;
  if (state.status === "loading") return <div className="ap-shimmer h-[220px] rounded-2xl" role="status" aria-label="Loading pay" />;
  if (state.status === "error" || !state.data) {
    return (
      <DCard title="Salary">
        <p className="text-[14px] text-(--ap-muted)">We could not load this person&apos;s pay. <button type="button" onClick={state.retry} className="font-bold text-(--ap-violet)">Try again</button></p>
      </DCard>
    );
  }
  const pay = state.data;
  const done = (next: StaffPay) => {
    state.replace(next);
    setSheet(null);
  };
  const t = pendingTotals(pay);
  const pending = pay.entries.filter((e) => e.status === "pending");
  return (
    <>
      <DCard title="Salary" right={pay.canRecord ? <button type="button" onClick={() => setSheet("salary")} className="ap-btn ap-btn-s h-10 px-4 text-[14px] font-semibold">{pay.salary ? "Change salary" : "Set salary"}</button> : undefined}>
        {pay.salary ? (
          <>
            <p className="m-0 leading-tight"><b className="text-[28px] font-extrabold tabular-nums text-(--ap-ink)">{naira(pay.salary.monthlyKobo)}</b><span className="ml-1.5 text-[14px] text-(--ap-muted)">a month</span></p>
            <p className="mt-1 text-[13px] text-(--ap-muted)">From {day(pay.salary.from)} · set by {pay.salary.setBy}</p>
            {pay.history.length > 1 ? (
              <ul className="mt-3 border-t border-(--ap-line-2) pt-2">
                {pay.history.slice(1, 4).map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-1.5 text-[13.5px]">
                    <span className="min-w-0 truncate text-(--ap-ink-2)">From {day(h.from)}{h.note ? ` · ${h.note}` : ""}</span>
                    <span className="shrink-0 tabular-nums text-(--ap-muted)">{naira(h.monthlyKobo)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="text-[14px] text-(--ap-muted)"><b className="block text-[15px] text-(--ap-ink)">Salary not set</b>Set it once and every new pay period starts from it.</p>
        )}
      </DCard>

      <DCard title="Allowances and deductions" right={pay.canRecord ? <button type="button" onClick={() => setSheet("entry")} aria-label="Add allowance or deduction" className="ap-btn ap-btn-p grid size-10 place-items-center rounded-full p-0 text-white!"><Plus className="size-5" strokeWidth={2.4} aria-hidden /></button> : undefined}>
        {pending.length ? (
          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl bg-(--ap-tint-soft) px-3.5 py-2.5 text-[14px]">
            <span className="text-(--ap-ink-2)">Next pay period</span>
            {t.allow ? <span className="tabular-nums text-(--ap-ok)">+{naira(t.allow)}</span> : null}
            {t.ded ? <span className="tabular-nums text-(--ap-rose)">−{naira(t.ded)}</span> : null}
            {pay.salary ? <b className="ml-auto tabular-nums text-(--ap-ink)">Pay {naira(t.net)}</b> : null}
          </div>
        ) : null}
        {pay.entries.length === 0 ? (
          <p className="text-[14px] text-(--ap-muted)">Nothing recorded. Allowances and deductions added here go into the next pay period.</p>
        ) : (
          <ul>
            {pay.entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 border-t border-(--ap-line-2) py-2.5 first:border-t-0">
                <span className="min-w-0 flex-1 leading-tight">
                  <b className={`block truncate text-[14.5px] max-[767px]:whitespace-normal ${e.status === "reversed" ? "text-(--ap-muted) line-through" : "text-(--ap-ink)"}`}>{e.reason}</b>
                  <span className="mt-0.5 block truncate text-[12.5px] text-(--ap-muted) max-[767px]:whitespace-normal">
                    {e.kind === "allowance" ? "Allowance" : "Deduction"} · {day(e.date)} · {e.recordedBy}
                    {e.status === "reversed" && e.reversedReason ? ` · Reversed: ${e.reversedReason}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3 max-[767px]:flex-col max-[767px]:items-end max-[767px]:gap-1">
                <span className={`shrink-0 text-[14.5px] font-bold tabular-nums ${e.status === "reversed" ? "text-(--ap-muted)" : e.kind === "allowance" ? "text-(--ap-ok)" : "text-(--ap-rose)"}`}>
                  {e.kind === "allowance" ? "+" : "−"}{naira(e.amountKobo)}
                </span>
                <span className="w-[150px] shrink-0 text-right max-[767px]:w-auto">
                  {e.status === "pending" ? (
                    <span className="inline-flex items-center gap-2">
                      <Pill tone="wt">Pending</Pill>
                      {pay.canRecord ? <button type="button" onClick={() => setSheet({ reverse: e })} className="text-[13px] font-bold text-(--ap-violet)">Reverse</button> : null}
                    </span>
                  ) : e.status === "applied" ? <Pill tone="ok">{e.periodLabel}</Pill> : <Pill tone="mute">Reversed</Pill>}
                </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </DCard>

      {sheet === "salary" ? <SalarySheet staffId={staffId} current={pay.salary?.monthlyKobo ?? null} onClose={() => setSheet(null)} onDone={done} /> : null}
      {sheet === "entry" ? <EntrySheet staffId={staffId} onClose={() => setSheet(null)} onDone={done} /> : null}
      {sheet && typeof sheet === "object" ? <ReverseSheet staffId={staffId} entry={sheet.reverse} onClose={() => setSheet(null)} onDone={done} /> : null}
    </>
  );
}

type Done = (next: StaffPay) => void;

function SalarySheet({ staffId, current, onClose, onDone }: { staffId: string; current: number | null; onClose: () => void; onDone: Done }) {
  const uid = useId();
  const [amount, setAmount] = useState(current ? String(koboToNaira(current)) : "");
  const [from, setFrom] = useState(today());
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kobo = nairaToKobo(amount);
  const ok = !!kobo && kobo > 0 && !!from;
  async function save() {
    setTried(true);
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const next = await setSalary(staffId, kobo!, from, note);
      toast.add({ title: "Salary saved", type: "success" });
      onDone(next);
    } catch (e) {
      setError(explainCaught(e, "The salary could not be saved. Nothing was changed."));
      setBusy(false);
    }
  }
  return (
    <Sheet title={current ? "Change salary" : "Set salary"} description="New pay periods start from this monthly amount. The old amount stays in the history." busy={busy} onClose={onClose}
      footer={<><button type="button" onClick={onClose} disabled={busy} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Cancel</button><button type="button" onClick={() => void save()} disabled={busy} className={`ap-btn ap-btn-p ${SHEET_BTN} text-white!`}>Save salary</button></>}>
      <label htmlFor={`${uid}-a`} className={LABEL}>Monthly salary</label>
      <MoneyInput id={`${uid}-a`} label="Monthly salary" value={amount} onChange={setAmount} invalid={tried && !ok} />
      {tried && !(kobo && kobo > 0) ? <FieldError>Type the monthly amount.</FieldError> : null}
      <label htmlFor={`${uid}-f`} className={`${LABEL} mt-4`}>Starts from</label>
      <DatePicker id={`${uid}-f`} title="Starts from" value={from} onChange={setFrom} placeholder="Choose a date" />
      <label htmlFor={`${uid}-n`} className={`${LABEL} mt-4`}>Note <span className="font-normal text-(--ap-muted)">(optional)</span></label>
      <input id={`${uid}-n`} className="ap-input" maxLength={120} placeholder="e.g. Pay review" value={note} onChange={(e) => setNote(e.target.value)} />
      {error ? <FieldError>{error}</FieldError> : null}
    </Sheet>
  );
}

function EntrySheet({ staffId, onClose, onDone }: { staffId: string; onClose: () => void; onDone: Done }) {
  const uid = useId();
  const [kind, setKind] = useState<LedgerKind>("deduction");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(today());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kobo = nairaToKobo(amount);
  const okAmount = !!kobo && kobo > 0;
  const okReason = reason.trim().length >= 2;
  async function save() {
    setTried(true);
    if (!okAmount || !okReason || !date) return;
    setBusy(true);
    setError(null);
    try {
      const next = await addEntry(staffId, kind, kobo!, reason, date);
      toast.add({ title: kind === "allowance" ? "Allowance added" : "Deduction added", type: "success" });
      onDone(next);
    } catch (e) {
      setError(explainCaught(e, "That could not be added. Nothing was changed."));
      setBusy(false);
    }
  }
  return (
    <Sheet title="Add allowance or deduction" description="It goes into this person's next pay period. Once that period is sent it is locked." busy={busy} onClose={onClose}
      footer={<><button type="button" onClick={onClose} disabled={busy} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Cancel</button><button type="button" onClick={() => void save()} disabled={busy} className={`ap-btn ap-btn-p ${SHEET_BTN} text-white!`}>{kind === "allowance" ? "Add allowance" : "Add deduction"}</button></>}>
      <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-1 rounded-xl bg-(--ap-line-2) p-1">
        {(["deduction", "allowance"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`h-10 rounded-lg text-[14px] font-bold ${kind === k ? "bg-(--ap-surface) text-(--ap-ink) shadow-sm" : "text-(--ap-muted)"}`}>
            {k === "deduction" ? "Deduction" : "Allowance"}
          </button>
        ))}
      </div>
      <label htmlFor={`${uid}-a`} className={`${LABEL} mt-4`}>Amount</label>
      <MoneyInput id={`${uid}-a`} label="Amount" value={amount} onChange={setAmount} invalid={tried && !okAmount} />
      {tried && !okAmount ? <FieldError>Type the amount.</FieldError> : null}
      <label htmlFor={`${uid}-r`} className={`${LABEL} mt-4`}>Reason</label>
      <input id={`${uid}-r`} className={`ap-input ${tried && !okReason ? "border-(--ap-rose)!" : ""}`} maxLength={80} placeholder={kind === "allowance" ? "e.g. Transport allowance" : "e.g. Lateness (3 days)"} value={reason} onChange={(e) => setReason(e.target.value)} />
      {tried && !okReason ? <FieldError>Say what it is for.</FieldError> : null}
      <label htmlFor={`${uid}-d`} className={`${LABEL} mt-4`}>Date</label>
      <DatePicker id={`${uid}-d`} title="Date" value={date} onChange={setDate} placeholder="Choose a date" />
      {error ? <FieldError>{error}</FieldError> : null}
    </Sheet>
  );
}

function ReverseSheet({ staffId, entry, onClose, onDone }: { staffId: string; entry: LedgerEntry; onClose: () => void; onDone: Done }) {
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const next = await reverseEntry(staffId, entry.id, why);
      toast.add({ title: "Reversed", type: "success" });
      onDone(next);
    } catch (e) {
      setError(explainCaught(e, "That could not be reversed. Nothing was changed."));
      setBusy(false);
    }
  }
  return (
    <Sheet title={`Reverse ${entry.reason}?`} description={`${entry.kind === "allowance" ? "+" : "−"}${naira(entry.amountKobo)} won't go into the next pay period. It stays on the record as reversed.`} busy={busy} onClose={onClose}
      footer={<><button type="button" onClick={onClose} disabled={busy} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>Keep it</button><button type="button" onClick={() => void go()} disabled={busy || why.trim().length < 2} className={`ap-btn ap-btn-danger ${SHEET_BTN}`}>Reverse</button></>}>
      <label htmlFor="rev-why" className={LABEL}>Why</label>
      <input id="rev-why" className="ap-input" maxLength={120} placeholder="e.g. Typed twice" value={why} onChange={(e) => setWhy(e.target.value)} />
      {error ? <FieldError>{error}</FieldError> : null}
    </Sheet>
  );
}
