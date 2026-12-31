"use client";

/**
 * Stage 3 phone screens for Payroll (sheets PA_Payroll and PA_PayPeriod). Phones only: desktop keeps PayrollList /
 * PayrollDetail as they are. Rows open their own page; sections open as pages (?view=), never content drawers.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { ShowMore } from "@/components/admin/ShowMore";
import { useBatch } from "@/components/admin/listKit";
import { PageHeading } from "@/components/applicant/primitives";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { ClientAvatar } from "@/components/client/ClientAvatar";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import { Wallet } from "@/components/client/icons";
import { toast } from "@/components/ui/toast";
import { remindPayroll, setPayrollStatus } from "@/lib/admin/payroll/live";
import { bucketOf, feeLabel, formatNaira, sumKobo, type PayrollBankDetail, type PayrollBucket, type PayrollPeriod } from "@/lib/admin/payroll/types";
import { explainCaught } from "@/lib/shared/error-messages";
import { BUCKET_LABEL, HISTORY_LABEL, longDay, shortAt, shortDay, stampAt } from "./parts";
import { PhonePaymentAccount } from "./PaymentAccount";
import { PayrollEditSheet } from "./PayrollSheets";
import { PayrollBankCell } from "./PayrollBankCell";
import { payrollDetailHref } from "./PayrollDetail";
import "@/components/admin/phone/pa.css";

const TONE: Record<PayrollBucket, ChipTone> = { draft: "mute", due: "warn", overdue: "bad", reported: "info", paid: "ok", cancelled: "mute" };
const ORDER: PayrollBucket[] = ["due", "overdue", "reported", "paid", "draft", "cancelled"];

/** The badge on the right: "Due 31 Dec" while it is waiting, otherwise the status. */
export function PhonePayChip({ p }: { p: PayrollPeriod }) {
  const b = bucketOf(p);
  return <StatusChip tone={TONE[b]}>{b === "due" ? `Due ${shortDay(p.dueDate)}` : BUCKET_LABEL[b]}</StatusChip>;
}

function Chevron() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-(--ap-faint)" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function useView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  return { view: params.get("view"), router, open: (v: string) => router.push(`${pathname}?view=${v}`, { scroll: true }) };
}

function SectionPage({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div>
        <h1 className="pa-h1 text-[24px]!">{title}</h1>
        {sub ? <p className="pa-sub mt-1">{sub}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PhonePayrollList({ items, canManage, onSaved }: { items: PayrollPeriod[]; canManage: boolean; onSaved: (p: PayrollPeriod) => void }) {
  const { view, open, router } = useView();
  const [tab, setTab] = useState<"all" | PayrollBucket>("all");
  const batch = useBatch(tab);

  if (view === "new" && canManage) {
    return <PayrollEditSheet asPage period={null} onClose={() => router.back()} onSaved={(p) => { onSaved(p); router.replace(payrollDetailHref(p.id)); }} />;
  }
  if (view === "account" || view === "account-edit") {
    return (
      <SectionPage title="Payment account" sub="Where clients pay">
        <PhonePaymentAccount editing={view === "account-edit"} onEdit={() => open("account-edit")} onDone={() => router.back()} />
      </SectionPage>
    );
  }

  const count = (b: PayrollBucket) => items.filter((p) => bucketOf(p) === b).length;
  const rows = items.filter((p) => tab === "all" || bucketOf(p) === tab);
  return (
    <>
      <PageHeading title="Payroll" />
      <div className="pa pa-body" style={{ gap: 12 }}>
        {items.length > 0 ? (
          <div role="group" aria-label="Status" className="pa-pills">
            <button type="button" className="pa-pill" aria-pressed={tab === "all"} onClick={() => setTab("all")}>All {items.length}</button>
            {ORDER.filter((b) => count(b) > 0).map((b) => (
              <button key={b} type="button" className="pa-pill" aria-pressed={tab === b} onClick={() => setTab(b)}>{BUCKET_LABEL[b]} {count(b)}</button>
            ))}
          </div>
        ) : null}
        {rows.length === 0 ? (
          <div className="pa-card"><p className="pa-empty">{items.length === 0 ? "No pay periods yet." : "No pay periods with this status."}</p></div>
        ) : (
          <>
            <div className="pa-card overflow-hidden">
              {rows.slice(0, batch.limit).map((p) => (
                <Link key={p.id} href={payrollDetailHref(p.id)} className="pa-row">
                  <ClientAvatar name={p.clientName} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block truncate">{p.clientName}</span>
                    <span className="pa-sub block truncate">{p.label} · {formatNaira(p.total)}</span>
                  </span>
                  <PhonePayChip p={p} />
                </Link>
              ))}
            </div>
            <ShowMore shown={Math.min(batch.limit, rows.length)} total={rows.length} onMore={batch.more} onClear={null} />
          </>
        )}
        <div className="pa-card overflow-hidden">
          <button type="button" onClick={() => open("account")} className="pa-row w-full text-left">
            <span className="pa-tile-ic"><Wallet className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="pa-nm block truncate">Payment account</span>
              <span className="pa-sub block truncate">Where clients pay</span>
            </span>
            <Chevron />
          </button>
        </div>
        {canManage ? <button type="button" className="pa-pbtn mt-1" onClick={() => open("new")}>New pay period</button> : null}
      </div>
    </>
  );
}

const days = (n: number | null) => (n === null ? "" : `${n} ${n === 1 ? "day" : "days"}`);

export function PhonePayPeriod({ p, canManage, canRemind, banks, bankNote, onChanged }: { p: PayrollPeriod; canManage: boolean; canRemind: boolean; banks: Map<string, PayrollBankDetail> | "none" | null; bankNote: string; onChanged: () => void }) {
  const { view, open, router } = useView();
  const [busy, setBusy] = useState(false);
  const where = p.outletName ?? "All outlets";
  const b = bucketOf(p);

  const editable = canManage && p.status !== "paid" && p.status !== "cancelled";
  if (view === "edit" && editable) {
    return <PayrollEditSheet asPage period={p} onClose={() => router.back()} onSaved={() => { onChanged(); router.back(); }} />;
  }

  if (view === "details") {
    const rows: [string, string | null][] = [
      ["Reference", p.reference],
      ["Client", p.clientName],
      ["Outlet", where],
      ["Period", `${longDay(p.periodStart)} to ${longDay(p.periodEnd)}`],
      ["Due", longDay(p.dueDate)],
      ["Sent", p.sentAt ? shortAt(p.sentAt) : null],
      ["Client says paid", p.reportedAt ? shortAt(p.reportedAt) : null],
      ["Paid", p.paidAt ? shortAt(p.paidAt) : null],
      ["Cancelled", p.cancelledAt ? shortAt(p.cancelledAt) : null],
    ];
    return (
      <SectionPage title="Pay period details" sub={`${p.clientName} · ${p.label}`}>
        <div className="pa-card overflow-hidden">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>
          ))}
        </div>
        {p.cancelReason ? <div className="pa-card mt-3"><p className="pa-empty">{p.cancelReason}</p></div> : null}
        {p.note ? <div className="pa-card mt-3"><p className="pa-empty">{p.note}</p></div> : null}
      </SectionPage>
    );
  }

  if (view === "history") {
    const items = [...p.history].reverse();
    return (
      <SectionPage title="History" sub={`${p.clientName} · ${p.label}`}>
        <div className="pa-card overflow-hidden">
          {items.length === 0 ? <p className="pa-empty">Nothing has happened to this pay period yet.</p> : items.map((h, i) => (
            <div key={`${h.at}-${i}`} className="pa-row">
              <span className="min-w-0 flex-1">
                <span className="pa-nm block truncate">{HISTORY_LABEL[h.action] ?? "Updated"}</span>
                <span className="pa-sub block truncate">{[h.by || "Beeliv team", stampAt(h.at), h.note ?? ""].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
          ))}
        </div>
      </SectionPage>
    );
  }

  if (view === "banks") {
    return (
      <SectionPage title="Bank accounts" sub={`${p.clientName} · ${p.label}`}>
        {banks === "none" ? <p role="alert" className="m-0 px-1 text-[13px] font-semibold text-(--ap-rose)">{bankNote}</p> : (
          <div className="pa-card overflow-hidden">
            {p.lines.map((l) => {
              const d = banks instanceof Map ? banks.get(l.personId) : undefined;
              return (
                <div key={l.id || l.personId} className="pa-row">
                  <AdminAvatar name={l.name} personId={l.personId} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block truncate">{l.name}</span>
                    <span className="pa-sub block truncate">{d ? `${d.bankName} · ${d.accountName}` : banks === null ? "Loading…" : "No bank details"}</span>
                  </span>
                  {d ? <span className="shrink-0 text-[14px] font-bold"><PayrollBankCell accountNumber={d.accountNumber} /></span> : null}
                </div>
              );
            })}
          </div>
        )}
      </SectionPage>
    );
  }

  const action: { label: string; run: () => Promise<unknown> } | null =
    b === "draft" && canManage
      ? { label: "Send to client", run: () => setPayrollStatus(p, "due") }
      : b === "reported" && canManage
        ? { label: "Confirm paid", run: () => setPayrollStatus(p, "paid") }
        : (b === "due" || b === "overdue") && canRemind
          ? { label: "Send reminder", run: () => remindPayroll(p.id) }
          : null;

  async function act() {
    if (!action) return;
    if (b === "draft" || b === "reported") {
      const ok = await confirmAction({
        tone: "neutral",
        title: b === "draft" ? `Send ${formatNaira(p.total)} to ${p.clientName}?` : `Confirm ${formatNaira(p.total)} as paid?`,
        description: `${p.clientName} · ${p.label}.`,
        points: b === "draft" ? ["The client sees the amount, the due date and the full breakdown.", "Reminders go out automatically before and after the due date."] : ["The client sees it as paid.", "Your name and the time go in the history."],
        confirmLabel: action.label,
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await action.run();
      toast.add({ title: b === "draft" ? "Sent to the client" : b === "reported" ? "Payment confirmed" : "Reminder sent", description: `${p.clientName} · ${p.label}`, type: "success" });
      onChanged();
    } catch (e) {
      toast.add({ title: "That didn't go through", description: explainCaught(e, "Please try again."), type: "error" });
    } finally {
      setBusy(false);
    }
  }

  const sections = [
    { key: "details", label: "Pay period details", sub: `${p.reference} · ${where}` },
    { key: "banks", label: "Bank accounts", sub: `${p.lines.length} staff` },
    { key: "history", label: "History", sub: p.history.length ? `${p.history.length} ${p.history.length === 1 ? "update" : "updates"}` : "Nothing yet" },
  ];

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="pa-card" style={{ padding: 16 }}>
        <div className="pa-cap normal-case! tracking-normal!">{p.clientName} · {p.label}</div>
        <b className="pa-nm mt-1.5 block text-[30px]! leading-tight tabular-nums">{formatNaira(p.total)}</b>
        <div className="mt-2 flex"><PhonePayChip p={p} /></div>
      </div>

      <div className="pa-cap" style={{ marginBottom: -6 }}>Staff ({p.lines.length})</div>
      <div className="pa-card overflow-hidden">
        {p.lines.length === 0 ? <p className="pa-empty">No staff on this pay period yet.</p> : p.lines.map((l) => (
          <div key={l.id || l.personId} className="pa-row">
            <AdminAvatar name={l.name} personId={l.personId} size={40} />
            <span className="min-w-0 flex-1">
              <span className="pa-nm block truncate">{l.name}</span>
              <span className="pa-sub block truncate">{[l.role, days(l.days)].filter(Boolean).join(" · ")}</span>
              <span className="pa-sub block">
                <span className="whitespace-nowrap">Salary {formatNaira(l.salary)}</span>
                {l.allowances.length ? <> · <b className="whitespace-nowrap text-[#17703a]">+{formatNaira(sumKobo(l.allowances.map((a) => a.amount)))}</b></> : null}
                {l.deductions.length ? <> · <b className="whitespace-nowrap text-[#a3123a]">−{formatNaira(sumKobo(l.deductions.map((d) => d.amount)))}</b></> : null}
              </span>
            </span>
            <b className="shrink-0 text-[14.5px] whitespace-nowrap tabular-nums">{formatNaira(l.net)}</b>
          </div>
        ))}
      </div>

      <div className="pa-cap" style={{ marginBottom: -6 }}>Summary</div>
      <div className="pa-card overflow-hidden">
        <div className="pa-kv"><span>Staff pay</span><b>{formatNaira(p.staffPay)}</b></div>
        <div className="pa-kv"><span>{feeLabel(p)}</span><b>{formatNaira(p.fee)}</b></div>
        <div className="pa-kv"><span>Total</span><b>{formatNaira(p.total)}</b></div>
      </div>

      <div className="pa-card overflow-hidden">
        {sections.map((s) => (
          <button key={s.key} type="button" onClick={() => open(s.key)} className="pa-row w-full text-left">
            <span className="min-w-0 flex-1">
              <span className="pa-nm block truncate">{s.label}</span>
              <span className="pa-sub block truncate">{s.sub}</span>
            </span>
            <Chevron />
          </button>
        ))}
      </div>

      {action ? <button type="button" className="pa-pbtn mt-1" disabled={busy} onClick={act}>{busy ? "Working…" : action.label}</button> : null}
      {editable ? <button type="button" className="pa-gbtn w-full" onClick={() => open("edit")}>Edit pay period</button> : null}
    </div>
  );
}
