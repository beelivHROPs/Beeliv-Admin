"use client";

/**
 * Settings → Security, shared by Admin, Client and Talent (docs/contracts/account-security.sql, POST /api/account/<app>/*):
 * change password (current + new + confirm), last signed in / out, the devices signed in to THIS app with "Sign out" each
 * and "Sign out everywhere else", and this device's Sign out. Live only reads the caller's own sessions; the localhost
 * preview shows clearly fake devices and changes nothing.
 */
import { useCallback, useEffect, useId, useState } from "react";
import { SectionCard } from "@/components/applicant/SectionCard";
import { toast } from "@/components/ui/toast";
import { useAuthLive } from "@/lib/ui/auth-live";

type App = "admin" | "client" | "talent";
/** One row per device; `ids` = every sign-in on that device (all ended together), `count` = how many. */
interface Session { id: string; ids?: string[]; count?: number; current: boolean; device: string; signedInAt: string | null; lastActiveAt: string | null }
interface Security { sessions: Session[]; lastSignInAt: string | null; lastSignInDevice: string | null; lastSignOutAt: string | null }

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).replace(",", "") : "";
const REASON: Record<string, string> = {
  wrong_password: "Your current password is not right.",
  weak_password: "Use at least 8 characters, with a number.",
  same_password: "Choose a password different from your current one.",
  mfa_required: "Confirm your sign-in code again, then try.",
  rate_limited: "Too many tries. Wait a few minutes, then try again.",
  not_found: "That device is already signed out.",
};
const PREVIEW: Security = {
  sessions: [
    { id: "p1", current: true, device: "Chrome on Windows (preview)", signedInAt: new Date(Date.now() - 3_600_000).toISOString(), lastActiveAt: new Date().toISOString() },
    { id: "p2", current: false, device: "Safari on iPhone (preview)", signedInAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), lastActiveAt: new Date(Date.now() - 86_400_000).toISOString() },
  ],
  lastSignInAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), lastSignInDevice: "Safari on iPhone (preview)", lastSignOutAt: new Date(Date.now() - 86_400_000).toISOString(),
};

async function post(app: App, action: string, body: Record<string, unknown> = {}) {
  const res = await fetch(`/api/account/${app}/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as Record<string, unknown> | null;
  if (j?.ok === true) return j;
  throw new Error(REASON[String(j?.reason ?? "")] ?? "That didn't work. Please try again.");
}

function PasswordForm({ app, live, onDone }: { app: App; live: boolean; onDone: () => void }) {
  const id = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (next.length < 8 || !/\d/.test(next)) return setError(REASON.weak_password);
    if (next !== confirm) return setError("The two new passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      if (live) await post(app, "password", { current, next });
      toast.add({ type: "success", title: live ? "Password changed" : "Preview: nothing was changed", description: live ? "You stay signed in on this device." : undefined });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Please try again.");
      setBusy(false);
    }
  };
  const field = "ap-input mt-1.5 w-full";
  return (
    <form className="mt-3 grid gap-3 min-[640px]:max-w-[420px]" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label htmlFor={`${id}-c`} className="text-[14px] font-semibold text-(--ap-ink-2)">Current password<input id={`${id}-c`} type="password" autoComplete="current-password" className={field} value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
      <label htmlFor={`${id}-n`} className="text-[14px] font-semibold text-(--ap-ink-2)">New password<input id={`${id}-n`} type="password" autoComplete="new-password" className={field} value={next} onChange={(e) => setNext(e.target.value)} required /></label>
      <label htmlFor={`${id}-r`} className="text-[14px] font-semibold text-(--ap-ink-2)">Confirm new password<input id={`${id}-r`} type="password" autoComplete="new-password" className={field} value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></label>
      <p className="text-[13px] text-(--ap-muted)">At least 8 characters, with a number.</p>
      {error ? <p role="alert" className="text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="ap-btn ap-btn-p ap-btn-sm text-white!">{busy ? "Saving..." : "Change password"}</button>
        <button type="button" disabled={busy} onClick={onDone} className="ap-btn ap-btn-s ap-btn-sm">Cancel</button>
      </div>
    </form>
  );
}

export function AccountSecurityActions({ onSignOut, app = "admin" }: { onSignOut: () => void; app?: App }) {
  const live = useAuthLive();
  const [data, setData] = useState<Security | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);

  const load = useCallback(async () => {
    if (!live) return setData(PREVIEW);
    setFailed(false);
    try {
      const j = await post(app, "get");
      setData({ sessions: (j.sessions as Session[]) ?? [], lastSignInAt: (j.lastSignInAt as string) ?? null, lastSignInDevice: (j.lastSignInDevice as string) ?? null, lastSignOutAt: (j.lastSignOutAt as string) ?? null });
    } catch {
      setFailed(true);
    }
  }, [app, live]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (key: string, run: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      if (live) await run();
      toast.add({ type: "success", title: live ? done : "Preview: nothing was changed" });
      await load();
    } catch (e) {
      toast.add({ type: "error", title: e instanceof Error ? e.message : "That didn't work. Please try again." });
    } finally {
      setBusy(null);
    }
  };
  const others = data?.sessions.filter((s) => !s.current) ?? [];
  const row = "flex flex-wrap items-center justify-between gap-3 border-t border-(--ap-line-2) py-3.5 first:border-t-0";

  return (
    <SectionCard id="s-security" title="Security">
      <div className={row}>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-(--ap-ink)">Password</p>
          <p className="text-[14px] text-(--ap-muted)">Change the password you use to sign in.</p>
        </div>
        {changing ? null : <button type="button" onClick={() => setChanging(true)} className="ap-btn ap-btn-s ap-btn-sm">Change password</button>}
      </div>
      {changing ? <PasswordForm app={app} live={live} onDone={() => setChanging(false)} /> : null}

      <div className={`${row} mt-1`}>
        <div className="min-w-0 text-[14px] leading-relaxed text-(--ap-ink-2)">
          <p><span className="font-semibold text-(--ap-ink)">Last signed in:</span> {data?.lastSignInAt ? `${when(data.lastSignInAt)}${data.lastSignInDevice ? ` on ${data.lastSignInDevice}` : ""}` : "This is your first sign-in here."}</p>
          <p><span className="font-semibold text-(--ap-ink)">Last signed out:</span> {data?.lastSignOutAt ? when(data.lastSignOutAt) : "Not yet"}</p>
        </div>
      </div>

      <div className="mt-2 border-t border-(--ap-line-2) pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[15px] font-semibold text-(--ap-ink)">Devices signed in</p>
          {others.length ? (
            <button type="button" disabled={busy !== null} onClick={() => void act("all", () => post(app, "revoke-others"), "Signed out of every other device")} className="text-[14px] font-bold text-(--ap-violet) disabled:opacity-50">
              Sign out everywhere else
            </button>
          ) : null}
        </div>
        <div className={!data && !failed ? "bv-refreshing" : ""} aria-busy={!data && !failed}>
          {failed ? (
            <p className="mt-2 text-[14px] text-(--ap-muted)">Your devices could not be loaded. <button type="button" onClick={() => void load()} className="font-bold text-(--ap-violet)">Try again</button></p>
          ) : (
            <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
              {(data?.sessions ?? []).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--ap-line-2) px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-(--ap-ink)">
                      {s.device}
                      {s.current ? <span className="ml-2 rounded-full bg-(--ap-tint) px-2 py-0.5 text-[12px] font-bold text-(--ap-violet)">This device</span> : null}
                    </p>
                    <p className="text-[13px] text-(--ap-muted)">{(s.count ?? 1) > 1 ? `${s.count} sign-ins · latest ${when(s.signedInAt)}` : `Signed in ${when(s.signedInAt)}`}{s.lastActiveAt ? ` · last active ${when(s.lastActiveAt)}` : ""}</p>
                  </div>
                  {s.current ? null : (
                    <button type="button" disabled={busy !== null} onClick={() => void act(s.id, () => post(app, "revoke", { sessionIds: s.ids?.length ? s.ids : [s.id] }), `Signed out of ${s.device}`)} className="ap-btn ap-btn-s ap-btn-sm">
                      {busy === s.id ? "Signing out..." : "Sign out"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <button type="button" onClick={onSignOut} className="ap-btn ap-btn-s mt-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ap-violet)">Sign out of this device</button>
    </SectionCard>
  );
}
