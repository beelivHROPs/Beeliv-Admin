"use client";

/**
 * DEV ONLY - which Admin identity the prototype is showing (HR officer, HR Manager or Operations).
 * Mirrors lib/admin/dev-controls.ts: a tiny external store behind a switch in
 * the "Prototype" bar of AdminShell. Real identity comes from Admin auth and the
 * server-side role later; nothing here is access control. Delete this file, the
 * switch in AdminShell and the ops-identity.css import when real auth lands.
 *
 * The stored choice is only read while prototype controls are visible, so a
 * production build always starts as HR.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
import { SHOW_PROTOTYPE_CONTROLS } from "@/lib/prototype";
import { resetPrototypeData } from "../dev-controls";
import type { AdminRoleId, AdminSession } from "../types";

const KEY = "bv-admin-proto-identity-v1";

/**
 * Prototype identities. "hr-officer-none" is an HR officer with NO assigned
 * clients (previews the empty scope state). HR Manager sees every client.
 * Trainer is deliberately absent until the role / capability design is agreed.
 */
export type AdminIdentityId = "hr-officer" | "hr-officer-none" | "hr-manager" | "ops";

export const IDENTITY_OPTIONS: { value: AdminIdentityId; label: string }[] = [
  { value: "hr-officer", label: "HR officer (2 clients)" },
  { value: "hr-officer-none", label: "HR officer (no clients)" },
  { value: "hr-manager", label: "HR Manager (all clients)" },
  { value: "ops", label: "Operations" },
];

const IDS = IDENTITY_OPTIONS.map((o) => o.value);

let identity: AdminIdentityId = "hr-officer";
/** Mirrors the prototype choice for the server (app/admin/(business)/layout.tsx), so localhost draws the chosen role's
 *  colours, menu and skeleton in the first paint, like live. Localhost only (prototype controls never ship). */
function mirrorToCookie(id: AdminIdentityId) {
  try { document.cookie = `bv-admin-proto-identity=${id}; path=/; max-age=31536000; samesite=lax`; } catch { /* no cookies */ }
}
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  if (!SHOW_PROTOTYPE_CONTROLS) return;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw && (IDS as string[]).includes(raw)) identity = raw as AdminIdentityId;
  } catch {
    // Storage unavailable: stay on the HR officer.
  }
  mirrorToCookie(identity);
}

/**
 * LIVE identity, seeded in the browser from the SERVER-verified session (components/admin/AdminLiveIdentity.tsx).
 * When set it wins over the prototype choice and the prototype switch is inert. Browser-only on purpose: module
 * state on the server is shared between requests, so it is never written there. Display only; the server's
 * session, Proxy and RLS checks remain the access boundary.
 */
let liveIdentity: AdminIdentityId | null = null;
/** The signed-in person's own name, email and phone (server-verified, display only). Never a sample person. */
export type LiveAdminProfile = { fullName: string; email: string; phone: string };
let liveProfile: LiveAdminProfile | null = null;
export function seedLiveAdminIdentity(next: AdminIdentityId, profile: LiveAdminProfile | null = null) {
  if (typeof window === "undefined") return;
  liveIdentity = next;
  liveProfile = profile; // A failed/new account load must clear the previous person.
}
export const getLiveAdminProfile = (): LiveAdminProfile | null => liveProfile;
/** The server-verified profile for THIS request (live only), so the server HTML already shows the real name. */
export const ServerAdminProfile = createContext<LiveAdminProfile | null>(null);
export function useLiveAdminProfile(): LiveAdminProfile | null {
  const server = useContext(ServerAdminProfile);
  return useSyncExternalStore(subscribeAdminIdentity, getLiveAdminProfile, () => server);
}
export const hasLiveAdminIdentity = (): boolean => liveIdentity !== null;

export function getAdminIdentity(): AdminIdentityId {
  load();
  return liveIdentity ?? identity;
}

export function setAdminIdentity(next: AdminIdentityId) {
  if (liveIdentity) return; // the real session decides; the prototype switch is inert
  load();
  if (next === identity) return;
  identity = next;
  if (SHOW_PROTOTYPE_CONTROLS) mirrorToCookie(next);
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // Keep in memory only.
  }
  listeners.forEach((l) => l());
  // Every mock adapter re-reads the (now different) scope.
  resetPrototypeData();
}

export function subscribeAdminIdentity(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * The server-verified identity for THIS request (live only; null in the prototype). Given by AdminLiveIdentity, so the
 * server HTML and hydration already draw the right role (menu, colours, Home) instead of HR first. Per request, never
 * module state, so one person's role can never reach another request.
 */
export const ServerAdminIdentity = createContext<AdminIdentityId | null>(null);
export const useServerAdminIdentity = () => useContext(ServerAdminIdentity);

/** The active identity; on the server / during hydration the server-verified one, or null in the prototype. */
export function useAdminIdentity(): AdminIdentityId | null {
  const server = useServerAdminIdentity();
  return useSyncExternalStore(subscribeAdminIdentity, getAdminIdentity, () => server);
}

/** The shell / navigation role: HR for both HR identities, ops for Operations. */
export function getAdminRole(): AdminRoleId {
  return getAdminIdentity() === "ops" ? "ops" : "hr";
}

/** The active role, or null on the server / during hydration (so screens can wait instead of flashing the wrong role). */
export function useAdminRole(): AdminRoleId | null {
  const server = useServerAdminIdentity();
  return useSyncExternalStore(subscribeAdminIdentity, getAdminRole, () => (server ? (server === "ops" ? "ops" : "hr") : null));
}

/** Prototype stand-in for the signed-in Operations user (FICTIONAL). */
export const OPS_ROLE_LABEL = "Head of Operations";
export const OPS_USER = { firstName: "Adaeze", lastName: "Sample" };

/**
 * An Operations session for the shell's name / role line. `hrLevel` carries the
 * role label because the shell shows that one string; the cast is prototype-only.
 */
export function opsSessionFrom(hr: AdminSession | null): AdminSession | null {
  if (!hr) return null;
  return {
    ...hr,
    id: "ops-user-1",
    role: "ops",
    hrLevel: OPS_ROLE_LABEL as unknown as AdminSession["hrLevel"],
    reference: "BLV-OPS-PLACEHOLDER-1",
    // Operations decides; it does not submit (project lead 2026-10-17).
    capabilities: { ...hr.capabilities, canSubmitForApproval: false, canApproveSelection: true },
    user: { ...OPS_USER, avatarUrl: null },
  };
}
