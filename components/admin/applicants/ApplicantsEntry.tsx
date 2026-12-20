"use client";

/** Phone gets the Stage 3 sheet screen (PA_Applicants); desktop keeps ApplicantsList unchanged. */
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { ApplicantsList } from "./ApplicantsList";
import { PhoneApplicants } from "./PhoneApplicants";

export function ApplicantsEntry() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneApplicants /> : <ApplicantsList />;
}
