"use client";

/**
 * Admin: one offer's letter (docs/contracts/offer-letter.sql). "Download PDF" = the browser's Print / Save as PDF (A4).
 * Before sending it shows the reader's own saved signature as a preview; sending signs it for good (the server signs
 * right before Send). Extra terms are edited in the offer's draft form.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, Download, Exclaim } from "@/components/applicant/icons";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { OfferLetterSheet } from "@/components/offer-letter/OfferLetterSheet";
import { getAdminLetter, type AdminLetter } from "@/lib/admin/offers/letter";
import { RestrictedError } from "@/lib/admin/adapter";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import "@/components/admin/phone/pa.css";
import { offerHref } from "./meta";
import { Restricted } from "./parts";

type State = { status: "loading" } | { status: "ready"; data: AdminLetter } | { status: "empty" } | { status: "error" } | { status: "restricted" };

export function OfferLetterView({ id }: { id: string }) {
  const phone = useIsPhone() === true;
  const [state, setState] = useState<State>({ status: "loading" });
  const load = useCallback(() => {
    getAdminLetter(id).then(
      (data) => setState(data ? { status: "ready", data } : { status: "empty" }),
      (e) => setState(e instanceof RestrictedError ? { status: "restricted" } : { status: "error" }),
    );
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const back = (
    <Link href={offerHref(id)} className="mb-3 inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-(--ap-violet)">
      <ChevronLeft className="size-5" aria-hidden="true" /> Offer
    </Link>
  );
  if (state.status === "restricted") return <>{back}<PageHeading title="Offer letter" /><Restricted what="Offers" /></>;
  if (state.status === "error") return <>{back}<PageHeading title="Offer letter" /><ErrorPanel title="We could not load the letter" retry={() => { setState({ status: "loading" }); load(); }} /></>;
  if (state.status === "empty") {
    return (
      <>
        {back}
        <PageHeading title="Offer letter" />
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={Exclaim} title="Offer not found" description="This offer does not exist or is outside your assigned clients and outlets." />
        </div>
      </>
    );
  }
  if (state.status === "loading") return <div className="ap-shimmer h-[520px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading the letter" />;

  const { data } = state;
  return (
    <div>
      <div className="print:hidden">
        {phone ? null : back}
        {phone ? null : (
          <PageHeading
            title="Offer letter"
            right={
              <button type="button" onClick={() => window.print()} className="ap-btn ap-btn-p h-11 text-white!">
                <Download className="size-4" aria-hidden="true" /> Download PDF
              </button>
            }
          />
        )}
        {data.editable ? (
          <div role="status" className="ap-card mb-4 rounded-2xl p-3.5 text-[15px] text-(--ap-ink-2)">
            {data.hasSignature ? (
              <>Not sent yet. Your signature below is a preview: it is added to the letter when you send the offer.</>
            ) : (
              <>
                Not sent yet. Draw your signature before sending: it is printed on the letter.{" "}
                <Link href="/admin/settings#s-signature" className="font-semibold text-(--ap-violet)">Draw signature</Link>
              </>
            )}
          </div>
        ) : null}
        {phone ? null : <p className="mb-4 text-[13px] text-(--ap-muted)">In the print window, choose &quot;Save as PDF&quot; to download it.</p>}
      </div>
      <OfferLetterSheet letter={data.letter} />
      {phone ? (
        <div className="pa mt-4 print:hidden">
          <button type="button" className="pa-pbtn" onClick={() => window.print()}>Download PDF</button>
        </div>
      ) : null}
    </div>
  );
}
