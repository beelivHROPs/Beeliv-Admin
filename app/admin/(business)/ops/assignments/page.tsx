import { redirect } from "next/navigation";

/** "Clients & HR" became HR coverage (project lead 2026-11-29). Old links keep working, including the unassigned filter. */
export default async function OpsAssignmentsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { show } = await searchParams;
  redirect(show === "unassigned" ? "/admin/ops/hr-coverage?quick=no-hr" : "/admin/ops/hr-coverage");
}
