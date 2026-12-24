"use client"

import * as React from "react"
import { Toast as ToastPrimitive } from "@base-ui/react/toast"
import { Bell, Check, CircleAlert, X } from "@/components/applicant/icons"
import { cn } from "@/lib/utils"
import { playAdminSound, soundForToast, type SoundName } from "@/lib/admin/sound"
import { useIsPhone } from "@/components/applicant/motion"

// Base UI toast with a standalone manager, so any client component can call
// `toast.add({ title, description, type })` directly.
export const toast = ToastPrimitive.createToastManager()

/**
 * Stage 3 phones (lead 2026-12-23: "they should just be highlighted text"): a short line of bold text on a bright
 * tint of its meaning colour, no box, icon or close; it fades by itself. One at a time, so repeated saves never
 * stack. Desktop uses the same tints (see BrightToast).
 */
const PHONE_TONE: Record<string, { pill: string }> = {
  success: { pill: "bg-[#d9f7e3] text-[#0f7a3a]" },
  error: { pill: "bg-[#ffe1e6] text-[#c8102e]" },
  warning: { pill: "bg-[#ffefc7] text-[#8a5300]" },
  info: { pill: "bg-[#f1e1fa] text-[#5b087b]" },
}

/** Mount once near the root (app/layout.tsx). */
export function Toaster() {
  const phone = useIsPhone()
  return (
    <ToastPrimitive.Provider toastManager={toast} limit={phone ? 1 : 3}>
      <ToastPrimitive.Portal>
        <ToastPrimitive.Viewport className="fixed inset-x-0 top-[calc(14px+env(safe-area-inset-top,0px))] z-[140] mx-auto flex w-[calc(100%-2rem)] max-w-[480px] flex-col items-center gap-2 min-[768px]:top-5">
          <ToastList />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  )
}

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager()
  // Sound cue for each NEW toast (errors, "Saved" confirmations). Silent everywhere except the Admin and
  // Client apps: playAdminSound checks the <html> app class itself, so Applicant / Staff are unaffected.
  const heard = React.useRef<Set<string>>(new Set())
  React.useEffect(() => {
    for (const t of toasts) {
      if (heard.current.has(t.id)) continue
      heard.current.add(t.id)
      // A toast may name its own sound (`data: { sound: "approved" }`); otherwise it is mapped from its type / title.
      const own = (t.data as { sound?: SoundName } | undefined)?.sound
      const name = own ?? soundForToast(t.type, t.title)
      if (name) playAdminSound(name)
    }
  }, [toasts])
  const phone = useIsPhone()
  return toasts.map((t) => <BrightToast key={t.id} t={t} phone={phone === true} />)
}

const ICON: Record<string, typeof Check> = { success: Check, error: CircleAlert, warning: CircleAlert, info: Bell }

/**
 * Lead 2026-12-23: one bright toast in every app and on every screen size. A soft tint of its meaning colour with
 * bold text (green = success, red = failure). Phones: one short line, no icon or close. Desktop: a small icon, the
 * title, an optional one-line detail and a close button, at the top centre.
 */
function BrightToast({ t, phone }: { t: ToastPrimitive.Root.ToastObject; phone: boolean }) {
  // A toast sent without a type is a confirmation, unless its words are negative ("isn't connected yet", "couldn't save").
  const negative = /n't\b|\bnot\b|\bfail|\bunable\b|\berror\b|\btry again\b/i.test(`${t.title ?? ""} ${t.description ?? ""}`)
  const kind = t.type && PHONE_TONE[t.type] ? t.type : negative ? "error" : "success"
  const tone = PHONE_TONE[kind]
  const role = kind === "error" ? "alert" : "status"
  if (phone)
    return (
      <ToastPrimitive.Root
        toast={t}
        role={role}
        style={{ fontFamily: "var(--font-phone-sans), Karla, system-ui, sans-serif" }}
        className={cn(
          "w-fit max-w-full rounded-full px-3.5 py-1.5 text-center shadow-[0_6px_18px_-8px_rgba(28,18,40,.3)] transition-all duration-300 ease-out data-ending-style:-translate-y-1 data-ending-style:opacity-0 data-limited:hidden data-starting-style:-translate-y-2 data-starting-style:opacity-0",
          tone.pill
        )}
      >
        <ToastPrimitive.Title className="text-[13.5px] leading-snug font-bold">{t.title ?? t.description}</ToastPrimitive.Title>
      </ToastPrimitive.Root>
    )
  const Icon = ICON[kind] ?? Check
  return (
    <ToastPrimitive.Root
      toast={t}
      role={role}
      style={{ fontFamily: "var(--font-phone-sans), Karla, system-ui, sans-serif" }}
      className={cn(
        "relative flex w-fit max-w-full items-center gap-2.5 rounded-full py-2 pr-10 pl-2.5 shadow-[0_10px_28px_-12px_rgba(28,18,40,.35)] transition-all duration-300 ease-out data-ending-style:-translate-y-1 data-ending-style:opacity-0 data-starting-style:-translate-y-2 data-starting-style:opacity-0",
        tone.pill
      )}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/70" aria-hidden="true">
        <Icon className="size-4" strokeWidth={2.6} />
      </span>
      <div className="min-w-0">
        <ToastPrimitive.Title className="text-[14.5px] leading-snug font-bold">{t.title ?? t.description}</ToastPrimitive.Title>
        {t.title && t.description ? <ToastPrimitive.Description className="text-[13px] leading-snug opacity-80">{t.description}</ToastPrimitive.Description> : null}
      </div>
      <ToastPrimitive.Close aria-label="Dismiss" className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full opacity-70 transition hover:bg-white/60 hover:opacity-100">
        <X className="size-3.5" />
      </ToastPrimitive.Close>
    </ToastPrimitive.Root>
  )
}
