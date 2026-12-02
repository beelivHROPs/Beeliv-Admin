"use client";

/**
 * Admin Settings: "My signature" (anyone who may manage offers: drawn once, printed on every letter they send) and
 * "Offer letter details" (HR Manager and Head of Operations: office address and RC number on the letterhead).
 * docs/contracts/offer-letter.sql. Shows nothing for people who may not manage offers.
 */
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { SectionCard } from "@/components/applicant/SectionCard";
import { Field, FormGrid, INPUT_CLS } from "@/components/applicant/apply/parts";
import { toast } from "@/components/ui/toast";
import { getLetterMe, saveLetterSettings, saveSignature, type LetterMe } from "@/lib/admin/offers/letter";
import { explainCaught } from "@/lib/shared/error-messages";

const W = 520;
const H = 160;
const MAX_CHARS = 22_000;

export function OfferLetterSettings() {
  const [me, setMe] = useState<LetterMe | null>(null);
  useEffect(() => {
    let gone = false;
    getLetterMe().then((m) => { if (!gone) setMe(m); }, () => undefined); // no access or not installed yet: nothing shows
    return () => { gone = true; };
  }, []);
  if (!me) return null;
  return (
    <>
      <SignatureSection me={me} onSaved={(signature) => setMe({ ...me, signature })} />
      {me.canSettings ? <DetailsSection me={me} onSaved={(settings) => setMe({ ...me, settings })} /> : null}
    </>
  );
}

function SignatureSection({ me, onSaved }: { me: LetterMe; onSaved: (s: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [drawn, setDrawn] = useState(false);
  const [editing, setEditing] = useState(!me.signature);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ctx = () => {
    const c = canvas.current?.getContext("2d");
    if (c) {
      c.lineWidth = 2.6;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.strokeStyle = "#1d1726";
    }
    return c;
  };
  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const c = ctx();
    const p = point(e);
    c?.beginPath();
    c?.moveTo(p.x, p.y);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const c = ctx();
    const p = point(e);
    c?.lineTo(p.x, p.y);
    c?.stroke();
    setDrawn(true);
  };
  const up = () => {
    drawing.current = false;
  };
  const clear = () => {
    ctx()?.clearRect(0, 0, W, H);
    setDrawn(false);
    setError(null);
  };

  async function save() {
    const data = canvas.current?.toDataURL("image/png") ?? "";
    if (!drawn || !data) return setError("Draw your signature in the box first.");
    if (data.length > MAX_CHARS) return setError("That signature is too detailed to save. Clear it and draw it again, a little simpler.");
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveSignature(data));
      setEditing(false);
      setDrawn(false);
      toast.add({ title: "Signature saved", description: "It is printed on every offer letter you send." });
    } catch (e) {
      setError(explainCaught(e, "Your signature was not saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveSignature(null));
      setEditing(true);
    } catch (e) {
      setError(explainCaught(e, "Your signature was not removed. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard id="s-signature" title="My signature">
      <p className="ap-sm mb-4">Printed on every offer letter you send, with your name ({me.name || "your name"}) and title ({me.title}) underneath. Letters already sent keep the signature they were sent with.</p>
      {!editing && me.signature ? (
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex h-[120px] w-full max-w-[360px] items-center justify-center rounded-xl border border-(--ap-line) bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- the saved signature is a small data URL */}
            <img src={me.signature} alt="Your saved signature" className="max-h-full max-w-full" />
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setEditing(true)} className="ap-btn ap-btn-s ap-btn-sm">Draw again</button>
            <button type="button" disabled={busy} onClick={remove} className="ap-btn ap-btn-sm border-transparent bg-transparent text-(--ap-rose) hover:bg-(--ap-rose-bg)">Remove</button>
          </div>
        </div>
      ) : (
        <>
          <canvas
            ref={canvas}
            width={W}
            height={H}
            aria-label="Signature pad: draw your signature with a mouse, trackpad or finger"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerLeave={up}
            className="block w-full max-w-[520px] cursor-crosshair touch-none rounded-xl border border-dashed border-(--ap-line) bg-white"
            style={{ aspectRatio: `${W} / ${H}` }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={save} className="ap-btn ap-btn-p ap-btn-sm text-white!">{busy ? "Saving..." : "Save signature"}</button>
            <button type="button" disabled={busy} onClick={clear} className="ap-btn ap-btn-s ap-btn-sm">Clear</button>
            {me.signature ? <button type="button" disabled={busy} onClick={() => { clear(); setEditing(false); }} className="ap-btn ap-btn-s ap-btn-sm">Cancel</button> : null}
          </div>
        </>
      )}
      {error ? <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
    </SectionCard>
  );
}

function DetailsSection({ me, onSaved }: { me: LetterMe; onSaved: (s: LetterMe["settings"]) => void }) {
  const [address, setAddress] = useState(me.settings.address);
  const [rc, setRc] = useState(me.settings.rcNumber);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = address.trim() !== me.settings.address || rc.trim() !== me.settings.rcNumber;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveLetterSettings(me.settings.revision, address, rc));
      toast.add({ title: "Letter details saved", description: "Used on every offer letter from now on." });
    } catch (e) {
      setError(explainCaught(e, "The details were not saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard id="s-letter" title="Offer letter details">
      <p className="ap-sm mb-4">Shown at the top of every offer letter. Leave a field empty to leave it off the letter.</p>
      <FormGrid>
        <Field label="Office address" htmlFor="letter-address">
          <textarea id="letter-address" className={INPUT_CLS} rows={3} maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Full office address" />
        </Field>
        <Field label="RC number (optional)" htmlFor="letter-rc">
          <input id="letter-rc" className={INPUT_CLS} maxLength={40} value={rc} onChange={(e) => setRc(e.target.value)} placeholder="e.g. RC 1234567" />
        </Field>
      </FormGrid>
      <div className="mt-4">
        <button type="button" disabled={busy || !changed} onClick={save} className="ap-btn ap-btn-p ap-btn-sm text-white!">{busy ? "Saving..." : "Save details"}</button>
      </div>
      {error ? <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
    </SectionCard>
  );
}
