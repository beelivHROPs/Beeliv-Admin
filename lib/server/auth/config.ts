import "server-only";
import type { AuthApp } from "./policy";
import { authMode } from "@/lib/auth/mode";
export function authConfig(app: AuthApp) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const origin = process.env[`AUTH_ORIGIN_${app.toUpperCase()}`];
  // Live builds always run the real backend: no on/off switches (lead 2026-12-27). Localhost previews stay on fixtures.
  if (authMode() !== "live") throw new Error("auth_unconfigured");
  if (!url || !key || !origin) {
    // Names only, never values: says exactly which Vercel setting to add.
    const missing = [["SUPABASE_URL", url], ["SUPABASE_PUBLISHABLE_KEY", key], [`AUTH_ORIGIN_${app.toUpperCase()}`, origin]].filter(([, v]) => !v).map(([n]) => n);
    console.error(`[auth] missing setting: ${missing.join(", ")}`);
    throw new Error("auth_unconfigured");
  }
  const project = new URL(url); const appOrigin = new URL(origin);
  if (project.protocol !== "https:" || !project.hostname.endsWith(".supabase.co") || !key.startsWith("sb_publishable_") || appOrigin.origin !== origin || (process.env.NODE_ENV === "production" && appOrigin.protocol !== "https:")) throw new Error("auth_unconfigured");
  return { url: project.origin, key, origin, cookieName: `beeliv-${app}-auth`, rememberName: `beeliv-${app}-remember` };
}
