"use client";

/** Phone gets the Stage 3 sheet screen (PA_Shortlist); desktop keeps ShortlistingList unchanged. */
import { useSearchParams } from "next/navigation";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhoneShortlist } from "./PhoneShortlist";
import { ShortlistingList } from "./ShortlistingList";

export function ShortlistingEntry() {
  const phone = useIsPhone();
  const sp = useSearchParams();
  if (phone === null) return null;
  return phone ? <PhoneShortlist initialVacancy={sp.get("vacancy") ?? ""} /> : <ShortlistingList />;
}
