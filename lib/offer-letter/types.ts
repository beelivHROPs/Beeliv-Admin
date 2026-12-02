/**
 * Offer letter data (docs/contracts/offer-letter.sql, offer_letter_json). Shared by the Admin and applicant letter pages.
 * Only real offer fields: public pay lines only, no invented terms. A signer appears once the letter was signed (sent),
 * or, on Admin before sending, as a preview of the reader's own saved signature.
 */
export interface OfferLetterSigner {
  name: string;
  title: string;
  /** PNG data URL. */
  signature: string;
  signedAt: string | null;
}

export interface OfferLetter {
  offerId: string;
  applicationId: string;
  reference: string;
  status: string;
  applicant: string;
  role: string;
  client: string;
  outlet: string;
  location: string;
  employmentType: string;
  reportingTo: string;
  startDate: string;
  expiresOn: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  pay: { label: string; value: string }[];
  extraTerms: string;
  letterRevision: number;
  signer: OfferLetterSigner | null;
  signed: boolean;
  company: { address: string; rcNumber: string } | null;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

export function parseOfferLetter(raw: unknown): OfferLetter {
  const i = rec(raw);
  const sg = rec(i.signer);
  const co = rec(i.company);
  const signature = str(sg.signature);
  return {
    offerId: str(i.offerId), applicationId: str(i.applicationId), reference: str(i.reference), status: str(i.status), applicant: str(i.applicant) || "Applicant",
    role: str(i.role), client: str(i.client), outlet: str(i.outlet), location: str(i.location), employmentType: str(i.employmentType), reportingTo: str(i.reportingTo),
    startDate: str(i.startDate), expiresOn: str(i.expiresOn) || null, sentAt: str(i.sentAt) || null, acceptedAt: str(i.acceptedAt) || null,
    pay: (Array.isArray(i.pay) ? i.pay : []).map((p) => ({ label: str(rec(p).label), value: str(rec(p).value) })).filter((p) => p.label && p.value),
    extraTerms: str(i.extraTerms), letterRevision: Number(i.letterRevision) || 0,
    signer: str(sg.name) && PNG.test(signature) ? { name: str(sg.name), title: str(sg.title), signature, signedAt: str(sg.signedAt) || null } : null,
    signed: i.signed === true,
    company: i.company ? { address: str(co.address), rcNumber: str(co.rcNumber) } : null,
  };
}
