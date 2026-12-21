"use client";

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAdminStaffPhotos } from "@/lib/admin/staff-photos";
import { ADMIN_ROLE_CLASS } from "./nav";

/** Same name, same colour, everywhere. Six palette slots; the phone CSS in app/admin/admin.css paints them (desktop keeps the soft tint). */
export const AVATAR_SLOTS = 6;
export function avatarSlot(name: string): number {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % AVATAR_SLOTS;
}

/** Face colours for the no-photo avatar, by slot (same as the approved boards; slot 0 follows the app's own face colour). */
const FACE = ["var(--admin-face, #c0678d)", "#8a7ab5", "#5fa58a", "#d08a5b", "#5b8fd0", "#b36bb0"];

/** No photo yet (lead 2026-12-08, approved boards): a white head-and-shoulders silhouette on the person's colour, never initials. */
function Silhouette() {
  return (
    <svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true" focusable="false">
      <circle cx="20" cy="16" r="7" fill="#fff" opacity=".95" />
      <path d="M6 40c1.5-8.5 7-12.5 14-12.5S32.5 31.5 34 40z" fill="#fff" opacity=".95" />
    </svg>
  );
}

/**
 * Admin avatar: a photo when the backend supplies one, otherwise a white silhouette
 * on the person's colour. With `viewable`, clicking it opens the person's photo in a dialog
 * (or "No profile photo"), same behaviour as the Client app's PersonPhoto. It
 * is a span, not a button, so it can sit inside row links and clickable rows:
 * the click is kept from reaching them. The signed-in user's own avatar in the
 * top bar / sidebar stays non-viewable.
 */
export function AdminAvatar({
  name, photoUrl: given, personId, staffReference, placementId, size = 38, className = "", viewable = false,
}: {
  name: string;
  photoUrl?: string | null;
  /** Staff ids from the row (live only): the staff member's Passport photograph is looked up by them (lib/admin/staff-photos.ts). */
  personId?: string | null;
  staffReference?: string | null;
  placementId?: string | null;
  size?: number;
  className?: string;
  viewable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const photoFor = useAdminStaffPhotos(!given && !!(personId || staffReference || placementId));
  const found = given || photoFor({ personId, reference: staffReference, placementId });
  const photoUrl = found && found !== failed ? found : null; // a link that fails to load falls back to the silhouette
  const face = photoUrl ? (
    <span aria-hidden="true" className={`inline-flex shrink-0 overflow-hidden rounded-full ${viewable ? "" : className}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed storage links; the image optimiser would cache them past expiry */}
      <img src={photoUrl} alt={name} width={size} height={size} referrerPolicy="no-referrer" onError={() => setFailed(photoUrl)} className="size-full rounded-full object-cover" />
    </span>
  ) : (
    <span
      aria-hidden="true"
      data-av={avatarSlot(name)}
      className={`inline-flex shrink-0 overflow-hidden rounded-full ${viewable ? "" : className}`}
      style={{ width: size, height: size, background: FACE[avatarSlot(name)] }}
    >
      <Silhouette />
    </span>
  );
  if (!viewable) return face;

  const stop = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        aria-label={`View photo of ${name}`}
        onClick={(e) => {
          stop(e);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            stop(e);
            setOpen(true);
          }
        }}
        className={`relative inline-flex shrink-0 cursor-zoom-in rounded-full max-[767px]:before:absolute max-[767px]:before:-inset-1 max-[767px]:before:content-[''] transition-transform hover:scale-[1.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ap-violet) ${className}`}
      >
        {face}
      </span>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`applicant-shell admin-theme ${ADMIN_ROLE_CLASS} w-auto max-w-[min(420px,calc(100vw-2rem))] gap-0 overflow-hidden border-(--ap-line) bg-(--ap-surface) p-0 text-(--ap-ink) max-[767px]:inset-0 max-[767px]:top-0 max-[767px]:left-0 max-[767px]:flex max-[767px]:h-dvh max-[767px]:max-h-none max-[767px]:w-screen max-[767px]:max-w-none max-[767px]:translate-x-0 max-[767px]:translate-y-0 max-[767px]:items-center max-[767px]:justify-center max-[767px]:rounded-none max-[767px]:border-0 max-[767px]:bg-black max-[767px]:[&_[data-slot=dialog-close]]:top-[max(12px,env(safe-area-inset-top))] max-[767px]:[&_[data-slot=dialog-close]]:size-11 max-[767px]:[&_[data-slot=dialog-close]]:rounded-full max-[767px]:[&_[data-slot=dialog-close]]:bg-white/15 max-[767px]:[&_[data-slot=dialog-close]]:text-white`}>
          <DialogTitle className="sr-only">Photo of {name}</DialogTitle>
          <DialogDescription className="sr-only">{photoUrl ? "Profile photo" : "No profile photo"}</DialogDescription>
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed storage links; the image optimiser would cache them past expiry
            <img src={photoUrl} alt={`Photo of ${name}`} width={840} height={840} referrerPolicy="no-referrer" onError={() => setFailed(photoUrl)} className="block aspect-square w-full object-cover max-[767px]:aspect-auto max-[767px]:h-auto max-[767px]:max-h-dvh max-[767px]:object-contain" />
          ) : (
            <div className="flex aspect-square w-[min(380px,calc(100vw-2rem))] items-center justify-center bg-(--ap-tint-soft) p-6 text-center max-[767px]:bg-transparent">
              <p className="text-[17px] font-semibold text-(--ap-muted) max-[767px]:text-white/80">No profile photo</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
