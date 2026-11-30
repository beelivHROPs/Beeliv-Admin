"use client";

/** Shared bits for Admin Payroll: status chip, date wording, row sub-line, history labels and the right-side drawer. */
import { useEffect, type ReactNode } from "react";
import { X } from "@/components/applicant/icons";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import { bucketOf, type PayrollBucket, type PayrollPeriod, type PayrollShownStatus, type PayrollStatus } from "@/lib/admin/payroll/types";

export const BUCKET_LABEL: Record<PayrollBucket, string> = { draft: "Draft", due: "Due", overdue: "Overdue", reported: "Payment reported", paid: "Paid", cancelled: "Cancelled" };
const BUCKET_TONE: Record<PayrollBucket, ChipTone> = { draft: "mute", due: "info", overdue: "bad", reported: "warn", paid: "ok", cancelled: "mute" };

export function PayrollChip({ p }: { p: { status: PayrollStatus; shownStatus: PayrollShownStatus } }) {
  const b = bucketOf(p);
  return <StatusChip tone={BUCKET_TONE[b]}>{BUCKET_LABEL[b]}</StatusChip>;
}

const LAGOS = "Africa/Lagos";
/** A date-only value ("2026-12-05") read as that calendar day, wherever the browser is. */
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);
/** "5 Dec" for a date-only value. */
export const shortDay = (iso: string) => (iso ? day(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).replace("Sept", "Sep") : "");
/** "Friday, 5 December 2026" for a date-only value. */
export const longDay = (iso: string) => (iso ? day(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
/** "2 Dec" for a timestamp, in Lagos time. */
export const shortAt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: LAGOS }).replace("Sept", "Sep") : "");
/** "2 Dec 2026, 14:05" for a timestamp, in Lagos time. */
export const stampAt = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: LAGOS }).replace("Sept", "Sep");
/** Today in Lagos as "YYYY-MM-DD". */
export const lagosToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: LAGOS, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const late = (n: number) => `${n} ${n === 1 ? "day" : "days"} late`;

/** The muted line under the status chip in the list. */
export function subLine(p: PayrollPeriod): string {
  switch (bucketOf(p)) {
    case "draft":
      return "Not sent yet";
    case "cancelled":
      return p.cancelledAt ? `Cancelled ${shortAt(p.cancelledAt)}` : "Cancelled";
    case "paid":
      return p.paidAt ? `Confirmed ${shortAt(p.paidAt)}` : "Confirmed";
    case "reported":
      return p.reportedAt ? `Client says paid ${shortAt(p.reportedAt)}` : "Client says paid";
    case "overdue":
      return late(p.daysLate);
    default:
      return p.lastReminderAt ? `Reminder sent ${shortAt(p.lastReminderAt)}` : p.sentAt ? `Sent ${shortAt(p.sentAt)}` : "";
  }
}

/** The line under the amount in the details hero. */
export function dueLine(p: PayrollPeriod): string {
  const b = bucketOf(p);
  if (b === "cancelled") return `Was due ${longDay(p.dueDate)}${p.cancelledAt ? ` · cancelled ${shortAt(p.cancelledAt)}` : ""}`;
  if (b === "paid") return `Was due ${longDay(p.dueDate)}${p.paidAt ? ` · confirmed ${shortAt(p.paidAt)}` : ""}`;
  if (p.daysLate > 0 && b !== "draft") return `Was due ${longDay(p.dueDate)} · ${late(p.daysLate)}`;
  return `Due ${longDay(p.dueDate)}`;
}

export const HISTORY_LABEL: Record<string, string> = {
  created: "Created as a draft",
  edited: "Edited",
  sent: "Sent to client",
  reported: "Client says paid",
  paid: "Payment confirmed",
  reopened: "Moved back to due",
  reminder: "Reminder sent",
  auto_reminder: "Reminder sent",
  cancelled: "Cancelled",
};

export const FIELD_LABEL = "mb-1.5 mt-4 block text-[13px] font-bold text-(--ap-ink-2)";
export const SECTION_LABEL = "mb-2 text-[13px] font-bold tracking-wide text-(--ap-muted) uppercase";

/**
 * Right-side drawer, the same approved panel as Assignment details (components/admin/staff/AssignmentsView.tsx):
 * backdrop, header with close, scrolling body, actions at the bottom. Bottom sheet on phones. Esc closes unless busy.
 */
export function Drawer({ title, onClose, busy = false, wide = false, footer, children }: { title: string; onClose: () => void; busy?: boolean; wide?: boolean; footer?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className={`absolute inset-y-0 right-0 flex ${wide ? "w-[min(480px,100vw)]" : "w-[min(430px,100vw)]"} flex-col bg-(--ap-surface) shadow-2xl max-[719px]:inset-x-0 max-[719px]:top-auto max-[719px]:max-h-[90dvh] max-[719px]:w-full max-[719px]:rounded-t-2xl max-[719px]:pb-[env(safe-area-inset-bottom,0px)]`}>
        <span className="mx-auto mt-2 hidden h-1 w-10 rounded-full bg-(--ap-line) max-[719px]:block" aria-hidden="true" />
        <div className="flex items-center justify-between border-b border-(--ap-line) px-5 py-3">
          <h2 className="m-0 text-[17px] font-extrabold">{title}</h2>
          <button type="button" autoFocus disabled={busy} onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-(--ap-line-2)" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex gap-2.5 border-t border-(--ap-line) px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}
