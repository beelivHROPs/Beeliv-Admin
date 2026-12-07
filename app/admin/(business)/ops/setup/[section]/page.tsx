import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { sampleDataOn } from "@/lib/env/sample-data";
import { isSetupSlug } from "@/components/admin/ops/setup/meta";
import { SetupSection } from "@/components/admin/ops/setup/SetupSection";

export const metadata: Metadata = { title: "Setup" };

export default async function SetupSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  // Live: these setup forms are preview-only; each step is done on its real page.
  const LIVE_TARGET: Record<string, string> = { company: "/admin/settings", invitations: "/admin/team-access", approvals: "/admin/jobs", notifications: "/admin/settings", roles: "/admin/team-access" };
  if (!sampleDataOn()) redirect(LIVE_TARGET[section] ?? "/admin/ops/setup");
  if (!isSetupSlug(section)) notFound();
  return <SetupSection slug={section} />;
}
