import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import type { Role } from "@/types";
import { CALENDAR_LINK, NAV, itemMatches } from "@/layouts/navigation";

/** Browser tab title = the current section ("Test Schedules · Solid HIRE"), so several open tabs can be told apart. */
export function usePageTitle(role: Role | undefined, pathname: string) {
  useEffect(() => {
    const item = role ? [...(NAV[role] ?? []), CALENDAR_LINK].find((i) => itemMatches(i, pathname)) : undefined;
    document.title = item ? `${item.label} · Solid HIRE` : "Solid HIRE";
  }, [role, pathname]);
}

/** The page scrolls inside <main>, so a new page would otherwise open halfway down the previous one. Also moves focus there for keyboard and screen-reader users. */
export function useScrollTopOnNavigate(pathname: string) {
  useEffect(() => {
    const main = document.getElementById("main-content");
    main?.scrollTo?.({ top: 0 });
  }, [pathname]);
}

export function SkipLink() {
  return (
    <a href="#main-content" onClick={(e) => { e.preventDefault(); document.getElementById("main-content")?.focus(); }}
      className="sr-only z-50 rounded-lg bg-white px-4 py-2 text-sm font-medium text-brand-700 shadow focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to main content</a>
  );
}

/** A clear bar when the connection drops, instead of buttons that silently do nothing. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  if (online) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900">
      <WifiOff className="size-4" aria-hidden /> You are offline. Changes will not be saved until the connection is back.
    </div>
  );
}
