import { AdminShell } from "@/components/admin/AdminShell";
import { AreaNotOpen } from "@/components/shared/AreaGate";
import { PilotMenuProvider } from "@/lib/pilot/context";
import { pilotMenuState } from "@/lib/pilot/server";
import { areaOpen, publicSiteUrl, sampleDataOn } from "@/lib/env/sample-data";
import { SampleDataBanner } from "@/components/admin/SampleDataBanner";
import { AdminLiveIdentity } from "@/components/admin/AdminLiveIdentity";
import { authMode } from "@/lib/auth/mode";
import { getSession } from "@/lib/server/auth/service";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { PrototypeServerIdentity } from "@/components/admin/PrototypeServerIdentity";
import type { AdminIdentityId, LiveAdminProfile } from "@/lib/admin/ops/identity";
import { adminClient } from "@/lib/server/auth/session";

// Real Admin role from the verified session (live auth only). Display only: the server checks stay the boundary.
async function liveIdentity(): Promise<{ id: AdminIdentityId; profile: LiveAdminProfile | null } | null> {
  if (authMode() !== "live") return null;
  // Per-request: the role belongs to whoever is signed in, so this must never be prerendered. Called OUTSIDE the
  // try so Next's request-time signal is not swallowed by the catch below.
  await connection();
  try {
    const { access } = await getSession("admin");
    if (!access) return null;
    const id: AdminIdentityId = access.role === "head_of_operations" ? "ops" : access.role === "hr_manager" ? "hr-manager" : "hr-officer";
    // The signed-in person's OWN profile only (their verified personId), for the header and Settings.
    let profile: LiveAdminProfile | null = null;
    try {
      const { data } = await adminClient("admin").from("auth_people").select("full_name,email,phone").eq("id", access.personId).maybeSingle();
      if (data) profile = { fullName: String(data.full_name ?? ""), email: String(data.email ?? ""), phone: String(data.phone ?? "") };
    } catch {
      profile = null; // never fall back to a sample person
    }
    return { id, profile };
  } catch {
    return null; // signed out or no access: Proxy and the area pages handle that; never guess a role
  }
}
// Localhost prototype only (the switch's cookie, lib/admin/ops/identity.ts): same first paint as live. Never in production.
const PROTO_IDS: AdminIdentityId[] = ["hr-officer", "hr-officer-none", "hr-manager", "ops"];
async function prototypeIdentity(): Promise<AdminIdentityId | null> {
  if (authMode() === "live" || process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_DEVELOPER_TOOLS !== "true") return null;
  const v = (await cookies()).get("bv-admin-proto-identity")?.value;
  return v && (PROTO_IDS as string[]).includes(v) ? (v as AdminIdentityId) : null;
}
const roleBoot = (ops: boolean) =>
  `(function(){try{var d=document.documentElement;d.classList.${ops ? "add" : "remove"}("admin-role-ops");localStorage.setItem("bv-admin-last-role","${ops ? "ops" : "hr"}")}catch(e){}})();`;
import { OrgRecordsModeProvider } from "@/components/admin/org-records/OrgRecordsModeProvider";
import { orgRecordsConfig } from "@/lib/server/org-records/mode";
import { TeamAccessModeProvider } from "@/components/admin/team-access/TeamAccessModeProvider";
import { teamAccessConfig } from "@/lib/server/auth/team-access-mode";

// Everything in Admin except sign-in, invitation, reset and setup (those sit outside this group so they are never
// gated; URLs are unchanged). A closed area returns the not-open page WITHOUT rendering {children}.
export default async function AdminBusinessLayout({ children }: LayoutProps<"/">) {
  if (!areaOpen("admin")) return <AreaNotOpen siteUrl={publicSiteUrl()} />;
  const [pilot, identity, proto] = await Promise.all([pilotMenuState(), liveIdentity(), prototypeIdentity()]);
  const roleId = identity?.id ?? proto;
  const shell = <AdminShell><SampleDataBanner on={!sampleDataOn()}>{children}</SampleDataBanner></AdminShell>;
  return (
    <PilotMenuProvider on={pilot.on} devSwitch={pilot.devSwitch}>
      <OrgRecordsModeProvider config={orgRecordsConfig()}>
        <TeamAccessModeProvider config={teamAccessConfig()}>
          {/* The verified role's colours in the FIRST paint on every device (lead 2026-12-29: Operations never shows HR
              colours while loading). Runs while the HTML is read, before the shell below is drawn. Presentation only. */}
          {roleId ? <script dangerouslySetInnerHTML={{ __html: roleBoot(roleId === "ops") }} /> : null}
          {identity ? <AdminLiveIdentity id={identity.id} profile={identity.profile}>{shell}</AdminLiveIdentity>
            : proto ? <PrototypeServerIdentity id={proto}>{shell}</PrototypeServerIdentity> : shell}
        </TeamAccessModeProvider>
      </OrgRecordsModeProvider>
    </PilotMenuProvider>
  );
}
