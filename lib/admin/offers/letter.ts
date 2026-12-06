/**
 * Offer letter for Admin (docs/contracts/offer-letter.sql): the letter of one offer, the signed-in person's drawn
 * signature, the company details, and the offer's optional extra terms. Live: /api/admin/offer-letter/*. Localhost
 * preview: kept in memory and built from the sample offers, so the prototype still works without a backend.
 */
import { errorFromReply, networkError } from "../../shared/error-messages";
import { RestrictedError } from "../adapter";
import { getOffer, offersAreLive } from "./service";
import { parseOfferLetter, type OfferLetter } from "@/lib/offer-letter/types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");

const REASON: Record<string, string> = {
  stale: "Someone changed this. Reload the page and try again.",
  invalid_request: "Check the details and try again.",
  not_found: "We can't find that offer. It may be outside your clients.",
  locked: "The offer was already sent, so its letter can't change any more.",
  no_signature: "Draw your signature first (Settings, My signature).",
  unavailable: "This could not be completed. Please try again.",
};
/** `allow`: refusal reasons returned to the caller instead of thrown (e.g. not_found on a read). */
async function call(action: string, body: Rec, allow: string[] = []): Promise<Rec> {
  const res = await fetch(`/api/admin/offer-letter/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true || allow.includes(str(j.reason))) return j;
  if (["no_access", "unauthenticated", "forbidden", "mfa_required"].includes(str(j.reason))) throw new RestrictedError();
  throw errorFromReply(j, undefined, REASON);
}

export interface LetterMe {
  name: string;
  title: string;
  signature: string | null;
  canSettings: boolean;
  settings: { address: string; rcNumber: string; revision: number };
}
export interface AdminLetter {
  editable: boolean;
  hasSignature: boolean;
  letter: OfferLetter;
}

/* ---- localhost preview (memory only) ---- */
const preview = {
  // Localhost preview only: a ready-drawn sample signature, so a signed letter can be seen without drawing one first.
  signature: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 80'%3E%3Cpath d='M12 56c14-30 28-42 36-36s-10 34-2 36 22-30 30-26-4 22 4 22 16-18 24-16 2 14 10 14 18-22 30-20M140 52c10-8 22-14 30-8s-6 16 4 14 30-16 44-12' fill='none' stroke='%231d1726' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" as string | null,
  settings: { address: "", rcNumber: "", revision: 0 },
  terms: new Map<string, { terms: string; revision: number }>(),
};
const PREVIEW_NAME = "Funke Sample";
const PREVIEW_TITLE = "HR Officer"; // matches the preview identity (Funke Sample, HR Officer)

export async function getLetterMe(): Promise<LetterMe> {
  if (!offersAreLive()) return { name: PREVIEW_NAME, title: PREVIEW_TITLE, signature: preview.signature, canSettings: true, settings: { ...preview.settings } };
  const j = await call("me", {});
  const s = rec(j.settings);
  return {
    name: str(j.name), title: str(j.title), signature: str(j.signature) || null, canSettings: j.canSettings === true,
    settings: { address: str(s.address), rcNumber: str(s.rcNumber), revision: Number(s.revision) || 0 },
  };
}

export async function saveSignature(image: string | null): Promise<string | null> {
  if (!offersAreLive()) {
    preview.signature = image;
    return image;
  }
  const j = await call("signature", { image: image ?? "" });
  return str(j.signature) || null;
}

export async function saveLetterSettings(revision: number, address: string, rcNumber: string): Promise<LetterMe["settings"]> {
  if (!offersAreLive()) {
    if (revision !== preview.settings.revision) throw new Error(REASON.stale);
    preview.settings = { address: address.trim(), rcNumber: rcNumber.trim(), revision: revision + 1 };
    return { ...preview.settings };
  }
  const s = rec((await call("settings", { revision, address, rcNumber })).settings);
  return { address: str(s.address), rcNumber: str(s.rcNumber), revision: Number(s.revision) || 0 };
}

export async function saveExtraTerms(offerId: string, revision: number, terms: string): Promise<{ letterRevision: number; extraTerms: string }> {
  if (!offersAreLive()) {
    const cur = preview.terms.get(offerId);
    if ((cur?.revision ?? 0) !== revision) throw new Error(REASON.stale);
    const next = { terms: terms.trim(), revision: revision + 1 };
    preview.terms.set(offerId, next);
    return { letterRevision: next.revision, extraTerms: next.terms };
  }
  const j = await call("terms", { offerId, revision, terms });
  return { letterRevision: Number(j.letterRevision) || 0, extraTerms: str(j.extraTerms) };
}

export async function getAdminLetter(offerId: string): Promise<AdminLetter | null> {
  if (!offersAreLive()) {
    const o = await getOffer(offerId);
    if (!o) return null;
    const editable = ["draft", "pending-approval", "approved"].includes(o.status);
    const t = preview.terms.get(offerId);
    const sig = preview.signature;
    return {
      editable, hasSignature: !!sig,
      letter: {
        offerId: o.id, applicationId: o.applicant.id, reference: o.reference, status: o.status, applicant: o.applicant.name, role: o.role, client: o.client, outlet: o.outlet,
        location: o.location, employmentType: o.employmentType, reportingTo: o.reportingTo, startDate: o.startDate, expiresOn: o.expiresAt, sentAt: o.sentAt,
        acceptedAt: o.status === "accepted" ? o.respondedAt : null, pay: o.pay.filter((p) => p.visibility === "public").map((p) => ({ label: p.label, value: p.value })),
        extraTerms: t?.terms ?? "", letterRevision: t?.revision ?? 0,
        signer: sig ? { name: PREVIEW_NAME, title: PREVIEW_TITLE, signature: sig, signedAt: editable ? null : o.sentAt } : null, signed: !editable && !!sig,
        company: { address: preview.settings.address, rcNumber: preview.settings.rcNumber },
      },
    };
  }
  const j = await call("get", { offerId }, ["not_found"]);
  if (j.ok !== true) return null;
  return { editable: j.editable === true, hasSignature: j.hasSignature === true, letter: parseOfferLetter(j.item) };
}
