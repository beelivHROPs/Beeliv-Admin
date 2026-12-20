"use client";

/** Phone gets the Stage 3 sheet screen (PA_Attendance); desktop keeps AttendanceList unchanged. */
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { AttendanceList } from "./AttendanceList";
import { PhoneAttendance } from "./PhoneAttendance";

export function AttendanceEntry() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneAttendance /> : <AttendanceList />;
}
