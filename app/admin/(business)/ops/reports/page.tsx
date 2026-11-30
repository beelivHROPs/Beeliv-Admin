import { redirect } from "next/navigation";

/** Merged into the HR Reports page (one Ops sidebar, project lead 2026-11-29). Old links keep working. */
export default function OpsReportsRedirect() {
  redirect("/admin/reports");
}
