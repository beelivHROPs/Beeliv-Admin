"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ConfirmHost, confirmAction } from "@/components/applicant/ConfirmDialog";
import { CircleAlert } from "@/components/applicant/icons";
import { CHANGE_FAILED, CHANGE_SAVED } from "@/lib/shared/read-cache";

/**
 * Two app-wide pop-ups (lead 2026-12-30: "in all apps"), mounted once in app/layout.tsx; no screen needs its own code.
 *
 * 1. "That didn't go through": when a save or other change can't reach the server, or the server fails (5xx). Wrong
 *    input and refusals (4xx) are explained by the screen itself, so they don't open this. At most one every 4 s, and
 *    never on top of another pop-up.
 * 2. "You haven't finished. Leave anyway?": after someone types into a form (not a search box) and, before saving,
 *    taps a link to another page, closes the pop-up or sheet the form is in (its X / Cancel / Esc), or closes the tab.
 *    A successful save or a form submit clears it. Sign-in pages are left alone.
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
    let lastFail = 0;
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
        description: "What you typed here hasn't been saved. If you leave now, it will be lost.",
        confirmLabel: "Leave anyway",
        cancelLabel: "Keep editing",
      });

    const onInput = (e: Event) => {
      const el = e.target;
      if (!e.isTrusted || !(el instanceof Element) || AUTH_PAGE.test(location.pathname)) return;
      if (!el.matches("input, textarea, select, [contenteditable='true']") || el.matches(NOT_A_FORM)) return;
      if (el.closest(".pt-confirm") || /search/i.test(`${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""}`)) return;
      typed.add(el);
    };
    const onSubmit = (e: Event) => forget(e.target instanceof Element ? e.target : null);
    const onSaved = () => typed.clear();
    const onFailed = () => {
      const now = Date.now();
      if (now - lastFail < 4000 || popupOpen()) return;
      lastFail = now;
      void confirmAction({
        tone: "danger",
        icon: CircleAlert,
        title: "That didn't go through",
        description: "Nothing was changed. Check your connection and try again.",
        confirmLabel: "Got it",
        hideCancel: true,
      });
    };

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
    window.addEventListener(CHANGE_FAILED, onFailed);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener(CHANGE_SAVED, onSaved);
      window.removeEventListener(CHANGE_FAILED, onFailed);
    };
  }, [router]);
  // A pop-up host for pages outside an app shell; when a shell host is mounted too, only one of them draws.
  return <ConfirmHost />;
}
