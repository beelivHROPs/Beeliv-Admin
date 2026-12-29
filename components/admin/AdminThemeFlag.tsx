"use client";

import { useEffect } from "react";
import { applyAdminTheme, clearAdminTheme } from "@/lib/admin/theme";

/**
 * Marks <html> with `admin-app` and the role class while the Admin area is
 * mounted, so the token overrides in app/admin/admin.css also reach layers that
 * portal to <body> (confirm dialog, sheets, popovers). The role class is
 * `admin-role-hr` for now; the Operations identity adds `admin-role-ops`.
 * Presentation only.
 */
export function AdminThemeFlag({ roleClass, settled = true }: { roleClass: string; settled?: boolean }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("admin-app", roleClass);
    // The head script may have added the last role used on this device (no HR flash for Operations while loading).
    // Once the real role is known it wins and is remembered; until then the head script's class is left alone.
    if (settled) {
      if (roleClass !== "admin-role-ops") root.classList.remove("admin-role-ops");
      try { window.localStorage.setItem("bv-admin-last-role", roleClass === "admin-role-ops" ? "ops" : "hr"); } catch { /* memory only */ }
    }
    applyAdminTheme();
    return () => {
      root.classList.remove("admin-app", roleClass);
      clearAdminTheme();
    };
  }, [roleClass, settled]);
  return null;
}
