"use client";

/** Assignment details as a full page (lead 2026-12-19): the same content as the side view, with room to read. */
import { useRouter } from "next/navigation";
import { BackHeader, BackLink } from "@/components/admin/ops/assign/kit";
import { useStaffMember } from "@/lib/admin/staff/hooks";
import type { AssignmentRow } from "@/lib/admin/staff/types";
import { AssignmentDetailsSheet, PhoneAssignment } from "./AssignmentsView";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { AdminState } from "./parts";

const LIST = "/admin/staff/assignments";

export function AssignmentPage({ staffId }: { staffId: string }) {
  const router = useRouter();
  const live = useStaffMember(staffId);
  const s = live.data;
  const current = s?.assignments.find((a) => a.status === "current") ?? null;
  const row: AssignmentRow | null = s ? { staffId: s.id, reference: s.reference, name: s.name, current, history: s.assignments.filter((a) => a !== current) } : null;
  const phone = useIsPhone();
  // Stage 3 phone (sheet PA_AssignmentDetail). Desktop below is untouched.
  if (phone) {
    return (
      <AdminState status={live.status} title="Assignment" what="this assignment" retry={live.retry}>
        {row ? <PhoneAssignment r={row} role={s?.role ?? ""} onReassign={() => router.push(`${LIST}?reassign=${encodeURIComponent(row.staffId)}`)} />
          : live.status === "empty" ? <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">We couldn&rsquo;t find this person. They may have been removed.</p></div></div> : null}
      </AdminState>
    );
  }
  return (
    <div className="mx-auto w-full max-w-[760px]">
      <BackHeader href={LIST} label="Assignments" title={s?.name ?? "Assignment"} />
      <BackLink href={LIST} label="Assignments" />
      <AdminState status={live.status} title="Assignment" what="this assignment" retry={live.retry}>
        {row ? (
          <div className="mt-4">
            <AssignmentDetailsSheet page r={row} onClose={() => router.push(LIST)} onReassign={() => router.push(`${LIST}?reassign=${encodeURIComponent(row.staffId)}`)} />
          </div>
        ) : live.status === "empty" ? <p className="ap-card mt-4 rounded-2xl p-5 text-[15px] text-(--ap-muted)">We couldn&rsquo;t find this person. They may have been removed.</p> : null}
      </AdminState>
    </div>
  );
}
