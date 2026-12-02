import type { Metadata } from "next";
import { OfferLetterView } from "@/components/admin/offers/OfferLetterView";

export const metadata: Metadata = { title: "Offer letter" };

export default async function OfferLetterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OfferLetterView id={id} />;
}
