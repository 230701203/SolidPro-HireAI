/** Remembers an invite link between opening it and signing in / registering (survives the email-verification round trip). */
const KEY = "solid-hire-referral";

export interface PendingReferral {
  token: string | null; // null once the backend has attached it (registration) and only the redirect is left
  openingId: number | null;
}

export function rememberReferral(r: PendingReferral): void {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* storage can be unavailable */ }
}

export function readReferral(): PendingReferral | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as PendingReferral;
    return typeof v === "object" && v !== null ? { token: v.token ?? null, openingId: v.openingId ?? null } : null;
  } catch { return null; }
}

export function clearReferral(): void {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

export const REFERRAL_VALID_DAYS = 3;
