"use client";

import { BoardHeading } from "@/components/admin/BoardHeading";
import { SectionCard } from "@/components/applicant/SectionCard";
import { Field, FormGrid, INPUT_CLS } from "@/components/applicant/apply/parts";
import { AccountSecurityActions } from "@/components/shared/AccountSecurityActions";
import { usePortalSignOut } from "@/lib/ui/use-portal-sign-out";
import { useLiveAdminProfile } from "@/lib/admin/ops/identity";
import { AdminAvatar } from "../AdminAvatar";
import { ProfilePhotoControl } from "@/components/shared/ProfilePhotoControl";
import { useOwnPhoto } from "@/lib/shared/own-photo";
import { AppearanceSection } from "./sections";
import { OfferLetterSettings } from "./OfferLetterSettings";
import { PhoneAccount, PhoneSettings, SET_ICON } from "./PhoneSettings";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { useAccessRole } from "@/lib/admin/role-access";

const ROLE_NAME: Record<string, string> = { head_of_operations: "Head of Operations", hr_manager: "HR Manager", hr_officer: "HR Officer" };

/** Live settings never load the fixture account, its devices, scopes or agreements. */
export function LiveSettingsBody() {
  const profile = useLiveAdminProfile();
  const ownPhoto = useOwnPhoto("admin", true);
  const signOut = usePortalSignOut("admin", { title: "Sign out of Beeliv Admin?", description: "You will be signed out on this device.", confirmLabel: "Sign out", cancelLabel: "Stay signed in" });
  const phone = useIsPhone();
  const role = useAccessRole();
  if (phone) {
    const name = profile?.fullName || "Your account";
    return (
      <PhoneSettings
        head={{ avatar: <AdminAvatar name={name} photoUrl={ownPhoto} size={48} />, name, sub: [role ? ROLE_NAME[role] : "", profile?.email].filter(Boolean).join(" · ") }}
        onSignOut={() => void signOut()}
        rows={[
          {
            key: "account", label: "Account and profile", sub: "Name, photo, phone", icon: SET_ICON.user,
            page: profile ? (
              <PhoneAccount
                avatar={<AdminAvatar name={name} photoUrl={ownPhoto} size={72} />}
                photoControl={<ProfilePhotoControl app="admin" live hasPhoto={!!ownPhoto} />}
                facts={[["Full name", profile.fullName], ["Phone number", profile.phone || "Not added"], ["Email", profile.email]]}
                note="Managed by your Beeliv sign-in. Contact Beeliv if your details need updating."
              />
            ) : <div className="pa-card"><p className="pa-empty">Your account details are unavailable. Refresh the page to try again.</p></div>,
          },
          { key: "security", label: "Password and security", sub: "Password, signed-in devices", icon: SET_ICON.lock, page: <AccountSecurityActions onSignOut={() => void signOut()} /> },
          { key: "signature", label: "My signature", sub: "For offer letters", icon: SET_ICON.pen, page: <OfferLetterSettings /> },
          { key: "appearance", label: "Appearance", sub: "Theme, motion, sounds", icon: SET_ICON.eye, page: <AppearanceSection /> },
        ]}
      />
    );
  }
  return <div>
    <BoardHeading title="Settings" lead="Your account, security and how Beeliv contacts you." />
    <div className="flex min-w-0 flex-col gap-5">
      <SectionCard id="s-profile" title="Account & profile">
        <div className="mb-5 flex items-center gap-3.5">
          <AdminAvatar name={profile?.fullName || "Your account"} photoUrl={ownPhoto} size={64} />
          <div className="min-w-0">
            <b className="block truncate text-[18px] text-(--ap-ink)">{profile?.fullName || "Your account"}</b>
            <ProfilePhotoControl app="admin" live hasPhoto={!!ownPhoto} />
          </div>
        </div>
        {profile ? <FormGrid>
          <Field label="Full name" htmlFor="live-account-name"><input id="live-account-name" className={INPUT_CLS} readOnly value={profile.fullName} /></Field>
          <Field label="Phone number" htmlFor="live-account-phone"><input id="live-account-phone" className={INPUT_CLS} readOnly value={profile.phone || "Not added"} /></Field>
          <Field label="Email" htmlFor="live-account-email"><input id="live-account-email" className={INPUT_CLS} readOnly value={profile.email} /></Field>
        </FormGrid> : <p className="ap-sm" role="status">Your account details are unavailable. Refresh the page to try again.</p>}
        <p className="ap-sm mt-4">Managed by your Beeliv sign-in. Contact Beeliv if your details need updating.</p>
      </SectionCard>
      <OfferLetterSettings />
      <AccountSecurityActions onSignOut={() => void signOut()} />
      <AppearanceSection />
    </div>
  </div>;
}
