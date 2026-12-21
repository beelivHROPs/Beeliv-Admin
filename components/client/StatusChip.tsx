import type { ReactNode } from "react";
import type { AttendanceStatus } from "@/lib/client/types";

/**
 * Status pill in the shared semantic colours (green / amber / red / blue),
 * written with tokens so it is correct in light and dark mode. The Applicant
 * `Chip` has no red tone, which Client needs for "Absent".
 */
const TONE = {
  ok: "bg-(--ap-ok-bg) text-(--ap-ok)",
  warn: "bg-(--ap-warn-bg) text-(--ap-warn)",
  bad: "bg-(--ap-rose-bg) text-(--ap-rose)",
  info: "bg-(--ap-info-bg) text-(--ap-info)",
  plum: "bg-(--ap-tint) text-(--ap-violet)",
  mute: "bg-(--ap-mute-bg,var(--ap-line-2)) text-(--ap-mute,var(--ap-muted))",
} as const;
/** The small leading dot (status system 2026-12-07). */
const DOT: Record<keyof typeof TONE, string> = {
  ok: "bg-(--ap-ok-dot,var(--ap-ok))",
  warn: "bg-(--ap-warn-dot,var(--ap-warn))",
  bad: "bg-(--ap-rose-dot,var(--ap-rose))",
  info: "bg-(--ap-info-dot,var(--ap-info))",
  plum: "bg-(--ap-violet)",
  mute: "bg-(--ap-mute-dot,var(--ap-faint))",
};
export type ChipTone = keyof typeof TONE;

export function StatusChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span data-pa-tone={tone} className={`inline-flex h-6 items-center gap-1.5 rounded-full pr-2.5 pl-2 text-[12px] font-bold whitespace-nowrap ${TONE[tone]}`}>
      <span aria-hidden="true" className={`size-[7px] shrink-0 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

const ATTENDANCE_TONE: Record<AttendanceStatus, ChipTone> = { present: "ok", late: "warn", absent: "bad", "on-leave": "info" };
const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = { present: "Present", late: "Late", absent: "Absent", "on-leave": "On leave" };

export function AttendanceChip({ status }: { status: AttendanceStatus }) {
  return <StatusChip tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</StatusChip>;
}
