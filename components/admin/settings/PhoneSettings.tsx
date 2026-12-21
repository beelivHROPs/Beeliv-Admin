"use client";

/**
 * Stage 3 phone Settings (PA_Settings / PA_SettingsAccount), approved phone pieces only (pa.css): the person's
 * header (PaHead), ONE card of rows (tile, title, grey line, arrow), Sign out as a quiet pill at the end.
 * Each row opens its own page (?view=<key>), never a drawer. The section's existing controls sit inside, with
 * their card restyled by .pa-sec (pa.css; phone only). Desktop keeps SettingsBody / LiveSettingsBody.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { PaHead } from "@/components/admin/phone/PaHead";
import "@/components/admin/phone/pa.css";

export type PhoneSettingsRow = { key: string; label: string; sub?: string; icon: string; page: ReactNode };

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-faint)">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export const SET_ICON = {
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6",
  lock: "M6 11h12v10H6zM9 11V8a3 3 0 0 1 6 0v3",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  pen: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.5-1.5L17 5l-3-1-1 2h-2L10 4 7 5l.5 2L6 8.5 4 8l-1 3 2 1v0l-2 1 1 3 2-.3L7.5 17 7 19l3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .3 1-3z",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01",
  org: "M4 20V8l8-4 8 4v12M9 20v-6h6v6",
} as const;

export function PhoneSettings({ head, rows, onSignOut }: { head: { avatar: ReactNode; name: string; sub: string }; rows: PhoneSettingsRow[]; onSignOut: () => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const open = rows.find((r) => r.key === params.get("view"));

  if (open) {
    return (
      <div className="pa pa-body pa-sec" style={{ gap: 12 }}>
        <h1 className="pa-h1 text-[24px]!">{open.label}</h1>
        {open.page}
      </div>
    );
  }

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <PaHead avatar={head.avatar} name={head.name} sub={head.sub} />
      <div className="pa-card overflow-hidden">
        {rows.map((r) => (
          <button key={r.key} type="button" className="pa-row w-full text-left" onClick={() => router.push(`${pathname}?view=${r.key}`, { scroll: true })}>
            <span className="pa-tile-ic" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={r.icon} /></svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="pa-nm block truncate">{r.label}</span>
              {r.sub ? <span className="pa-sub block truncate">{r.sub}</span> : null}
            </span>
            <Arrow />
          </button>
        ))}
      </div>
      <button type="button" onClick={onSignOut} className="pa-gbtn w-full justify-center">Sign out</button>
    </div>
  );
}

/** PA_SettingsAccount: big photo with Change photo, then the details as label / value rows (read-only on live). */
export function PhoneAccount({ avatar, photoControl, facts, note }: { avatar: ReactNode; photoControl: ReactNode; facts: [string, string][]; note: string }) {
  return (
    <>
      <div className="flex items-center gap-3.5">
        {avatar}
        <div className="min-w-0">{photoControl}</div>
      </div>
      <div className="pa-card">
        {facts.map(([k, v]) => (
          <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>
        ))}
      </div>
      <p className="pa-sub whitespace-normal!">{note}</p>
    </>
  );
}
