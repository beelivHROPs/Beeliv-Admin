"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ConfirmHost, confirmAction } from "@/components/applicant/ConfirmDialog";
import { CHANGE_SAVED } from "@/lib/shared/read-cache";

/**
 * The app-wide "You haven't finished. Leave anyway?" pop-up (lead 2026-12-30/31), mounted once in app/layout.tsx; no
 * screen needs its own code. After someone types into a form (not a search box) and, before saving, they:
 * - swipe or press back on the device or browser,
 * - tap a link to another page or the page's own back arrow,
 * - close the pop-up or sheet the form is in (its X / Cancel / Esc), or close the tab,
 * they are asked to stay and save (or save a draft) or leave anyway. A successful save or a form submit clears it.
 * Sign-in pages are left alone. (The old "That didn't go through" pop-up was removed: lead 2026-12-31.)
 */
const NOT_A_FORM = "[type='search'], [type='password'], [role='combobox'], [role='search'] *, [data-no-guard], [data-no-guard] *";
const AUTH_PAGE = /^\/(login|signup|sign-in|forgot-password|reset-password|verify-email|auth)(\/|$)/;
const DIALOG = "[role='dialog'], [role='alertdialog']";
const CLOSER = /^(close|cancel|go back|back)\b/i;
const BACK = /^(go )?back\b/i; // a page's own back arrow (a button, not a link)

export function ActionGuards() {
  const router = useRouter();
  useEffect(() => {
    const typed = new Set<Element>();
    let bypass = false;
    let armed = false; // an extra history entry is in place so a device "back" can be caught
    const live = () => [...typed].filter((el) => el.isConnected);
    const dirtyIn = (scope: Element | null) => live().some((el) => !scope || scope.contains(el));
    const forget = (scope: Element | null) => {
      for (const el of [...typed]) if (!el.isConnected || !scope || scope.contains(el)) typed.delete(el);
    };
    const popupOpen = () => !!document.querySelector(".pt-confirm");
    const askLeave = () =>
      confirmAction({
        tone: "caution",
        title: "You haven't finished. Leave anyway?",
        description: "What you typed here hasn't been saved. Stay to save it, or save it as a draft, before you go. If you leave now, it will be lost.",
        confirmLabel: "Leave anyway",
        cancelLabel: "Stay and save",
      });

    const onInput = (e: Event) => {
      const el = e.target;
      if (!e.isTrusted || !(el instanceof Element) || AUTH_PAGE.test(location.pathname)) return;
      if (!el.matches("input, textarea, select, [contenteditable='true']") || el.matches(NOT_A_FORM)) return;
      if (el.closest(".pt-confirm") || /search/i.test(`${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""}`)) return;
      typed.add(el);
      arm();
    };
    // A device swipe-back or the browser's back button: one extra history entry for the same page is added once
    // something is typed, so "back" lands on it first and the pop-up can ask before really leaving.
    const arm = () => {
      if (armed) return;
      armed = true;
      history.pushState({ ...(history.state ?? {}), bvGuard: 1 }, "", location.href);
    };
    const onPop = (e: PopStateEvent) => {
      if (!armed || bypass) return;
      armed = false;
      if (!live().length || popupOpen()) return;
      // Runs before the page's own "back" handling (a sheet or form that closes on back) and stops it, so nothing closes.
      e.stopImmediatePropagation();
      arm(); // stay on this page while asking
      void askLeave().then((ok) => {
        if (!ok) return;
        typed.clear();
        armed = false;
        bypass = true;
        history.go(-2); // past the extra entry and this page: where "back" was going
        window.setTimeout(() => { bypass = false; }, 800);
      });
    };
    const onSubmit = (e: Event) => forget(e.target instanceof Element ? e.target : null);
    const onSaved = () => typed.clear();

    const onClick = (e: MouseEvent) => {
      if (bypass || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target instanceof Element ? e.target : null;
      if (!t || t.closest(".pt-confirm") || !live().length) return;
      // A link to another page.
      const a = t.closest<HTMLAnchorElement>("a[href]");
      if (a && a.target !== "_blank" && !a.hasAttribute("download")) {
        const url = new URL(a.href, location.href);
        if (url.origin !== location.origin || url.pathname === location.pathname) return;
        e.preventDefault();
        e.stopPropagation();
        void askLeave().then((ok) => {
          if (!ok) return;
          typed.clear();
          router.push(url.pathname + url.search + url.hash);
        });
        return;
      }
      // The X / Cancel of a pop-up or sheet that holds what was typed, or the page's own back arrow.
      const btn = t.closest<HTMLButtonElement>("button");
      if (!btn || btn.type === "submit") return;
      const dialog = btn.closest(DIALOG);
      const name = (btn.getAttribute("aria-label") || btn.textContent || "").trim();
      if (dialog ? !CLOSER.test(name) || !dirtyIn(dialog) : !BACK.test(name)) return;
      e.preventDefault();
      e.stopPropagation();
      void askLeave().then((ok) => {
        if (!ok) return;
        forget(dialog);
        bypass = true;
        btn.click();
        bypass = false;
      });
    };
    const onKey = (e: KeyboardEvent) => {
      if (bypass || e.key !== "Escape" || popupOpen()) return;
      const dialogs = document.querySelectorAll(DIALOG);
      const dialog = dialogs[dialogs.length - 1] ?? null;
      if (!dialog || !dirtyIn(dialog)) return;
      e.preventDefault();
      e.stopPropagation();
      const from = document.activeElement instanceof HTMLElement ? document.activeElement : dialog;
      void askLeave().then((ok) => {
        if (!ok) return;
        forget(dialog);
        bypass = true;
        from.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        bypass = false;
      });
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!live().length) return;
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener(CHANGE_SAVED, onSaved);
    window.addEventListener("popstate", onPop, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener(CHANGE_SAVED, onSaved);
      window.removeEventListener("popstate", onPop, true);
    };
  }, [router]);
  // A pop-up host for pages outside an app shell; when a shell host is mounted too, only one of them draws.
  return <ConfirmHost />;
}
