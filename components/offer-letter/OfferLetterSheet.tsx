/**
 * The offer letter itself (approved layout: docs/design-references/offer-letter-preview-2026-12-02.html). A4, print-ready:
 * "Download PDF" is the browser's Print / Save as PDF; @media print hides everything on the page except this sheet.
 * Only real offer fields; a missing address, RC number, reporting line or signature simply does not show.
 */
import type { OfferLetter } from "@/lib/offer-letter/types";

const day = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
const dayLong = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");

const CSS = `
.ol-sheet { --ol-ink:#1d1726; --ol-muted:#6b6478; --ol-line:#e7e1ec; --ol-plum:#2A0B47; --ol-gold:#C1AC75; --ol-gold-soft:#f6f1e4;
  max-width:794px; margin:0 auto; background:#fff; color:var(--ol-ink); box-shadow:0 10px 40px rgba(42,11,71,.10); border-radius:4px; padding:56px 64px 48px; position:relative; font-size:15px; line-height:1.6; }
/* Lead 2026-12-26: a faint tiled Beeliv mark behind the letter (like a bank notice), on screen and in the PDF. */
.ol-sheet::before { content:""; position:absolute; inset:0; background:url(/beeliv-logo-mark-hd.png) repeat center / 104px auto; opacity:.045; pointer-events:none; border-radius:inherit; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
.ol-sheet > *:not(.ol-bar) { position:relative; }
.ol-sheet .ol-bar { position:absolute; inset:0 0 auto 0; height:6px; background:linear-gradient(90deg,var(--ol-plum),#5b2a86 70%,var(--ol-gold)); border-radius:4px 4px 0 0; }
.ol-sheet header { display:flex; justify-content:space-between; align-items:flex-start; gap:24px; padding-bottom:22px; border-bottom:1px solid var(--ol-line); }
.ol-sheet header img { width:88px; height:auto; display:block; }
.ol-sheet .ol-co { text-align:right; font-size:13px; color:var(--ol-muted); line-height:1.5; white-space:pre-line; }
.ol-sheet .ol-co b { color:var(--ol-plum); font-size:14px; }
.ol-sheet .ol-meta { display:flex; justify-content:space-between; margin:26px 0 8px; font-size:13px; color:var(--ol-muted); }
/* The real Newsreader serif is --font-serif-d (app/layout.tsx); --font-newsreader is a sans font despite its name. */
.ol-sheet h2 { font-family:var(--font-serif-d), 'Newsreader', Georgia, 'Times New Roman', serif; font-weight:600; font-size:30px; line-height:1.15; color:var(--ol-plum); margin:18px 0; letter-spacing:-.01em; }
.ol-sheet p { margin:0 0 14px; }
.ol-sheet .ol-terms { margin:22px 0; background:#fff; border:1px solid var(--ol-line); border-radius:12px; overflow:hidden; }
.ol-sheet .ol-terms > div { display:grid; grid-template-columns:210px 1fr; gap:16px; padding:11px 18px; border-top:1px solid var(--ol-line); }
.ol-sheet .ol-terms > div:first-child { border-top:0; }
.ol-sheet .ol-terms dt { color:var(--ol-muted); font-size:13.5px; }
.ol-sheet .ol-terms dd { margin:0; font-weight:700; }
.ol-sheet .ol-pay { background:var(--ol-gold-soft); }
.ol-sheet .ol-extra { margin:0 0 18px; white-space:pre-line; }
.ol-sheet .ol-extra b { display:block; margin-bottom:4px; }
.ol-sheet .ol-respond { margin:24px 0; padding:16px 18px; border-left:3px solid var(--ol-gold); background:#fbf9f4; border-radius:0 10px 10px 0; }
.ol-sheet .ol-sign { display:grid; grid-template-columns:minmax(0,300px); margin-top:28px; }
.ol-sheet .ol-sigimg { height:64px; display:flex; align-items:flex-end; }
.ol-sheet .ol-sigimg img { max-height:64px; max-width:220px; }
.ol-sheet .ol-line { border-top:1px solid var(--ol-ink); padding-top:8px; font-size:13px; color:var(--ol-muted); }
.ol-sheet .ol-line b { color:var(--ol-ink); display:block; font-size:14px; }
.ol-sheet footer { margin-top:44px; padding-top:14px; border-top:1px solid var(--ol-line); display:flex; justify-content:space-between; font-size:11.5px; color:var(--ol-muted); }
/* Phone (lead 2026-12-26: match the new phone design, as Admin's copy does): Karla body, Lora title, 20px card,
   soft shadow, no print bar; terms read as a small grey label ABOVE a bold value, never squeezed side by side. */
@media screen and (max-width:767px) {
  .ol-sheet { font-family:var(--font-phone-sans), Karla, system-ui, sans-serif; padding:20px 18px 18px; border-radius:20px; box-shadow:0 1px 2px rgba(28,18,40,.05),0 8px 24px -14px rgba(28,18,40,.18); font-size:15px; line-height:1.55; }
  .ol-sheet .ol-bar { display:none; }
  .ol-sheet header { padding-bottom:16px; align-items:center; }
  .ol-sheet header img { width:64px; }
  .ol-sheet .ol-co { font-size:12.5px; }
  .ol-sheet .ol-meta { margin:16px 0 10px; flex-direction:column-reverse; gap:2px; font-size:12.5px; }
  .ol-sheet .ol-meta span:last-child { font-weight:700; letter-spacing:.06em; text-transform:uppercase; }
  .ol-sheet h2 { font-family:var(--font-phone-serif), Lora, Georgia, serif; font-size:24px; margin:14px 0; }
  .ol-sheet .ol-terms { margin:18px 0; border-radius:16px; }
  .ol-sheet .ol-terms > div { grid-template-columns:1fr; gap:2px; padding:12px 14px; }
  .ol-sheet .ol-terms dt { font-size:12.5px; font-weight:600; letter-spacing:.02em; color:#7a727c; }
  .ol-sheet .ol-terms dd { font-size:16px; font-weight:600; }
  .ol-sheet .ol-respond { margin:18px 0; padding:14px; border-left:0; border-radius:16px; }
  .ol-sheet .ol-sign { grid-template-columns:1fr; gap:22px; margin-top:22px; }
  .ol-sheet footer { margin-top:28px; flex-direction:column; gap:2px; }
}
@media print {
  @page { size:A4; margin:12mm; }
  body * { visibility:hidden !important; }
  .ol-print, .ol-print * { visibility:visible !important; }
  .ol-print { position:absolute; left:0; top:0; width:100%; }
  .ol-sheet { box-shadow:none; max-width:none; padding:24px 8px 0; border-radius:0; }
  .ol-sheet::before { opacity:.05; }
  .ol-sheet .ol-bar { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  .ol-sheet .ol-pay, .ol-sheet .ol-respond { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
}
`;

export function OfferLetterSheet({ letter }: { letter: OfferLetter }) {
  const first = letter.applicant.split(/\s+/)[0] || letter.applicant;
  const placed = [letter.client, letter.outlet].filter(Boolean).join(", ");
  const company = letter.company;
  const sent = letter.sentAt ?? new Date().toISOString();
  return (
    <div className="ol-print">
      <style>{CSS}</style>
      <article className="ol-sheet" aria-label="Offer letter">
        <div className="ol-bar" />
        <header>
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo printed as-is; the image optimiser adds nothing on a printed page */}
          <img src="/beeliv-logo-mark-hd.png" alt="Beeliv Hospitality" width={88} height={96} />
          <div className="ol-co">
            <b>Beeliv Hospitality</b>
            {company?.address ? <><br />{company.address}</> : null}
            <br />hello@beeliv.co
            {company?.rcNumber ? <><br />{company.rcNumber}</> : null}
          </div>
        </header>

        <div className="ol-meta">
          <span>{letter.reference ? `Ref: ${letter.reference}` : ""}</span>
          <span>{day(sent)}</span>
        </div>

        <p><b>{letter.applicant}</b></p>

        <h2>Offer of employment: {letter.role}</h2>

        <p>Dear {first},</p>
        <p>
          We are pleased to offer you the role of <b>{letter.role}</b>
          {letter.client ? <> with <b>{placed}</b></> : null}, on the terms below.
        </p>

        <dl className="ol-terms">
          <div><dt>Role</dt><dd>{letter.role}</dd></div>
          {placed ? <div><dt>Placed with</dt><dd>{placed}</dd></div> : null}
          {letter.location ? <div><dt>Location</dt><dd>{letter.location}</dd></div> : null}
          {letter.employmentType ? <div><dt>Employment type</dt><dd>{letter.employmentType}</dd></div> : null}
          {letter.startDate ? <div><dt>Start date</dt><dd>{dayLong(letter.startDate)}</dd></div> : null}
          {letter.reportingTo ? <div><dt>Reporting to</dt><dd>{letter.reportingTo}</dd></div> : null}
          {letter.pay.map((p, n) => (
            <div key={n} className="ol-pay"><dt>{p.label}</dt><dd>{p.value}</dd></div>
          ))}
        </dl>

        {letter.extraTerms ? (
          <div className="ol-extra">
            <b>Further terms</b>
            {letter.extraTerms}
          </div>
        ) : null}

        <p>
          You agree to follow the <b>Beeliv Staff Welfare, HR &amp; Workplace Policy (BH-HR-001)</b>, available in your Beeliv account.
        </p>

        {letter.acceptedAt ? null : (
          <div className="ol-respond">
            <b>{letter.expiresOn ? `Please respond by ${dayLong(letter.expiresOn)}.` : "Please respond on your Beeliv account."}</b>
            <br />
            Accept or decline in My Applications on talent.beeliv.co.{letter.expiresOn ? " After that date, this offer expires." : ""}
          </div>
        )}

        <p>We look forward to welcoming you.</p>
        <p>Yours sincerely,</p>

        {/* Lead 2026-12-26: Beeliv signs alone; the applicant accepts in the app and Admin sees the status. */}
        <div className="ol-sign">
          <div>
            <div className="ol-sigimg">
              {/* eslint-disable-next-line @next/next/no-img-element -- the drawn signature is a small data URL saved with the letter */}
              {letter.signer ? <img src={letter.signer.signature} alt={`Signature of ${letter.signer.name}`} /> : null}
            </div>
            <div className="ol-line">
              {letter.signer ? <b>{letter.signer.name}</b> : null}
              {letter.signer?.title ? <>{letter.signer.title}<br /></> : null}
              For Beeliv Hospitality
            </div>
          </div>
        </div>

        <footer>
          <span>Beeliv Hospitality · hello@beeliv.co</span>
          <span>{letter.reference}</span>
        </footer>
      </article>
    </div>
  );
}
