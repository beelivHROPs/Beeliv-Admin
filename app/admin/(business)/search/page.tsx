import type { Metadata } from "next";
import { SearchEntryPage } from "@/components/admin/search/PhoneSearch";

export const metadata: Metadata = { title: "Search" };

/** Phones: the design sheet's Search (Stage 3). Desktop: the "See all results" page. */
export default function Page() {
  return <SearchEntryPage />;
}
