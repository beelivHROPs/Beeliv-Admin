"use client";

/**
 * One attendance record, opened from its row (Attendance page and the staff record's Attendance tab).
 * A short summary in a side panel (bottom sheet on phones) with two ways on: the full record and the staff profile.
 */
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { X } from "@/components/applicant/icons";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";

export type AttendanceSummary = {
  personId: string;
  name: string;
  role?: string;
  dateLabel: string;
  shift: string;
  checkIn: string | null;
  checkOut: string | null;
  statusLabel: string;
  tone: ChipTone;
  client?: string;
  outlet?: string;
  note?: string;
  fullHref?: string;
  staffHref?: string;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-(--ap-line-2) py-3 first:border-t-0">
      <span className="text-[13px] font-semibold text-(--ap-muted)">{label}</span>
      <span className="text-right text-[15px] font-semibold text-(--ap-ink)">{children}</span>
    </div>
  );
}

export function AttendanceDetailsSheet({ a, onClose }: { a: AttendanceSummary; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Attendance for ${a.name}`}>
      <button type="button" aria-label="Close details" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-y-0 right-0 flex w-[min(400px,100vw)] flex-col bg-(--ap-surface) text-(--ap-ink) shadow-2xl max-[719px]:inset-x-0 max-[719px]:top-auto max-[719px]:max-h-[85dvh] max-[719px]:w-full max-[719px]:rounded-t-2xl max-[719px]:pb-[env(safe-area-inset-bottom,0px)]">
        <span className="mx-auto mt-2 hidden h-1 w-10 rounded-full bg-(--ap-line) max-[719px]:block" aria-hidden="true" />
        <div className="flex items-center justify-between border-b border-(--ap-line) px-4 py-3">
          <h2 className="m-0 text-[17px] font-extrabold">Attendance details</h2>
          <button type="button" autoFocus onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-(--ap-line-2)" aria-label="Close details">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="flex items-center gap-3">
            <AdminAvatar name={a.name} personId={a.personId} size={48} />
            <div className="min-w-0 leading-tight">
              <b className="block truncate text-[17px]">{a.name}</b>
              {a.role ? <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{a.role}</span> : null}
            </div>
          </div>
          <div className="mt-4 rounded-2xl bg-(--ap-tint-soft) p-4">
            <StatusChip tone={a.tone}>{a.statusLabel}</StatusChip>
            <b className="mt-2 block text-[18px]">{a.dateLabel}</b>
            <span className="text-[14px] text-(--ap-ink-2)">{a.shift}</span>
          </div>
          <div className="mt-3">
            <Field label="Checked in">{a.checkIn ?? "Not recorded"}</Field>
            <Field label="Checked out">{a.checkOut ?? "Not recorded"}</Field>
            {a.client ? <Field label="Client">{a.client}</Field> : null}
            {a.outlet ? <Field label="Outlet">{a.outlet}</Field> : null}
          </div>
          {a.note ? <p className="mt-3 rounded-xl bg-(--ap-tint-soft) p-3 text-[14px] text-(--ap-ink-2)">{a.note}</p> : null}
        </div>
        {a.fullHref || a.staffHref ? (
          <div className="flex gap-2 border-t border-(--ap-line) px-4 py-3">
            {a.fullHref ? (
              <Link href={a.fullHref} className="ap-btn ap-btn-p flex-1 justify-center">
                View full record
              </Link>
            ) : null}
            {a.staffHref ? (
              <Link href={a.staffHref} className="ap-btn ap-btn-s flex-1 justify-center">
                Staff profile
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
