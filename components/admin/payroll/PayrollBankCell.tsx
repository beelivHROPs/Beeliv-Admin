"use client";

/**
 * A staff member's bank account number on the payroll detail page, MASKED by default ("•••• ••• 4821").
 * Only the last digits are in the page while masked.
 *
 * Reveal (prototype only, `revealable`): the existing reason dialog (ReasonDialog from SensitiveValue), then the
 * existing audit record (recordReveal in lib/admin/sensitive.ts, shown in Operations Activity), then the fictional
 * sample number for REVEAL_SECONDS with a countdown, masked again after. Who may reveal: canRevealSensitive.
 * Live: no reveal and no audit backend exist yet (payroll.sql has no staff bank fields), so live is masked only.
 * Nothing here is access control; the real check, value and audit record must live on the server.
 */
import { useEffect, useState } from "react";
import { Eye, LockKeyhole } from "@/components/applicant/icons";
import { ReasonDialog } from "@/components/admin/SensitiveValue";
import { useAdminIdentity } from "@/lib/admin/ops/identity";
import { canRevealSensitive, maskDisplay, recordReveal, REVEAL_SECONDS, sampleBankFor } from "@/lib/admin/sensitive";

export function PayrollBankCell({ name, last4, revealable, href }: { name: string; last4: string; revealable: boolean; href: string }) {
  const identity = useAdminIdentity();
  const allowed = revealable && identity !== null && canRevealSensitive(identity, { kind: "staff", inScope: true });
  const [asking, setAsking] = useState(false);
  const [until, setUntil] = useState<number | null>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (until === null) return;
    const tick = () => {
      const s = Math.ceil((until - Date.now()) / 1000);
      if (s <= 0) setUntil(null);
      else setLeft(s);
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [until]);

  // Switching the prototype identity masks again at once.
  const [seen, setSeen] = useState(identity);
  if (seen !== identity) {
    setSeen(identity);
    if (until !== null) setUntil(null);
  }

  const record = `Bank account, ${name}`;
  const reveal = (reason: string) => {
    recordReveal({ record, reason, href });
    setUntil(Date.now() + REVEAL_SECONDS * 1000);
    setLeft(REVEAL_SECONDS);
    setAsking(false);
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {until !== null ? (
        <>
          <span className="font-mono text-[14px] tracking-wider text-(--ap-ink)">{sampleBankFor(name, last4).accountNumber}</span>
          <span role="status" className="text-[12.5px] text-(--ap-muted)">
            Hides in {left}s
          </span>
          <button type="button" onClick={() => setUntil(null)} className="ap-hit text-[12.5px] font-bold text-(--ap-violet)">
            Hide
          </button>
        </>
      ) : (
        <>
          <span className="inline-flex items-center gap-1.5 font-mono text-[14px] tracking-wider whitespace-nowrap text-(--ap-muted)" aria-label={`Account number hidden, ending ${last4}`}>
            <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
            <span aria-hidden="true">{maskDisplay(last4)}</span>
          </span>
          {allowed ? (
            <button type="button" onClick={() => setAsking(true)} aria-haspopup="dialog" aria-label={`Reveal ${name}'s account number`} className="ap-btn ap-btn-s ap-btn-sm">
              <Eye className="size-3.5" aria-hidden="true" /> Reveal
            </button>
          ) : null}
        </>
      )}
      {asking ? <ReasonDialog label="Bank account" record={record} onCancel={() => setAsking(false)} onConfirm={reveal} /> : null}
    </span>
  );
}
