import { redirect } from "next/navigation";

/** Merged into the HR Assignments page (one Ops sidebar, project lead 2026-11-29). Old links keep working. */
export default function OpsStaffRedirect() {
  redirect("/admin/staff/assignments");
}
