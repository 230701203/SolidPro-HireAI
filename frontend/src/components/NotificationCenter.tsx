import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Bell, CalendarClock, CalendarX, CheckCheck, ChevronDown, ClipboardCheck, FileText, Layers, Minus, Upload, Video, X, type LucideIcon } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { timeAgo } from "@/utils/format";
import type { AppNotification, Page } from "@/types";

/** Event the live stream fires on `window` for each notification pushed by the server. */
/** Dispatch on window to open the bell's panel from anywhere (e.g. the dashboard's unread link). */
export const OPEN_NOTIFICATIONS_EVENT = "open-notifications";
export const LIVE_NOTIFICATION_EVENT = "live-notification";
export interface LiveNotification { id: number; type: string; title: string; message: string; link: string | null; created_at?: string }

const STEP = 10;
/** How long the window stays open after the last arrival or interaction before it tucks itself away. */
export const AUTO_MINIMIZE_MS = 10_000;
export const CATCHUP_KEY = "notif-catchup-";

/** Icon and colour per kind of notification, so a glance tells a result from an invitation from a cancellation. */
const STYLES: Record<string, { icon: LucideIcon; chip: string; bar: string }> = {
  test_submitted: { icon: ClipboardCheck, chip: "bg-emerald-100 text-emerald-700", bar: "bg-emerald-500" },
  assessment_completed: { icon: ClipboardCheck, chip: "bg-emerald-100 text-emerald-700", bar: "bg-emerald-500" },
  application_info_provided: { icon: FileText, chip: "bg-brand-100 text-brand-700", bar: "bg-brand-600" },
  application_withdrawn: { icon: FileText, chip: "bg-slate-100 text-slate-700", bar: "bg-slate-400" },
  result_released: { icon: Award, chip: "bg-violet-100 text-violet-700", bar: "bg-violet-500" },
  test_invitation: { icon: CalendarClock, chip: "bg-sky-100 text-sky-700", bar: "bg-sky-500" },
  test_accepted: { icon: CalendarClock, chip: "bg-sky-100 text-sky-700", bar: "bg-sky-500" },
  test_cancelled: { icon: CalendarX, chip: "bg-red-100 text-red-700", bar: "bg-red-500" },
  cancelled: { icon: CalendarX, chip: "bg-red-100 text-red-700", bar: "bg-red-500" },
  reschedule_requested: { icon: CalendarClock, chip: "bg-amber-100 text-amber-800", bar: "bg-amber-500" },
  reschedule_response: { icon: CalendarClock, chip: "bg-amber-100 text-amber-800", bar: "bg-amber-500" },
  reschedule_update: { icon: CalendarClock, chip: "bg-amber-100 text-amber-800", bar: "bg-amber-500" },
  interview_assigned: { icon: Video, chip: "bg-indigo-100 text-indigo-700", bar: "bg-indigo-500" },
  application_submitted: { icon: FileText, chip: "bg-brand-100 text-brand-700", bar: "bg-brand-600" },
  bulk_batch_complete: { icon: Upload, chip: "bg-teal-100 text-teal-700", bar: "bg-teal-500" },
};
const FALLBACK = { icon: Bell, chip: "bg-slate-100 text-slate-700", bar: "bg-slate-400" };
export const notificationStyle = (type: string) => STYLES[type] ?? FALLBACK;

function Badge({ type, size = "md" }: { type: string; size?: "sm" | "md" }) {
  const { icon: Icon, chip } = notificationStyle(type);
  return <span className={`flex shrink-0 items-center justify-center rounded-xl ${chip} ${size === "sm" ? "size-8" : "size-10"}`} aria-hidden><Icon className={size === "sm" ? "size-4" : "size-5"} /></span>;
}

type Item = LiveNotification & { sticky?: boolean };

/**
 * Corner notifications. After signing in, everything that arrived while the user was away appears as a stack of folders
 * (the newest in front, the others peeking out behind); one click fans the stack out into a list. Notifications that
 * arrive while the app is open join the same stack and fade out on their own if nothing else is waiting.
 */
export function NotificationPopups({ userId }: { userId?: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [arrivals, setArrivals] = useState(0); // bumps on every arrival, so the window reopens and its timer restarts
  const navigate = useNavigate();
  const qc = useQueryClient();

  // Once per sign-in: fetch what is still unread.
  useEffect(() => {
    if (userId === undefined) return;
    const key = CATCHUP_KEY + userId;
    try { if (sessionStorage.getItem(key)) return; } catch { /* private mode: show it each time */ }
    let cancelled = false;
    void api.get<Page<AppNotification>>("/notifications", { params: { page: 1, page_size: 50, unread_only: true } })
      .then(({ data }) => {
        if (cancelled) return; // (React re-runs effects in dev: only the run that finishes marks the sign-in as handled)
        try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ }
        const unread = data.items.filter((n) => !n.is_read).map((n): Item => ({ ...n, sticky: true }));
        setItems((cur) => [...cur, ...unread.filter((n) => !cur.some((c) => c.id === n.id))].sort((a, b) => b.id - a.id));
        if (unread.length) setArrivals((v) => v + 1);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [userId]);

  useEffect(() => {
    const onNew = (e: Event) => {
      const n = (e as CustomEvent<LiveNotification>).detail;
      setItems((cur) => [{ ...n }, ...cur.filter((c) => c.id !== n.id)]);
      setArrivals((v) => v + 1);
    };
    window.addEventListener(LIVE_NOTIFICATION_EVENT, onNew);
    return () => window.removeEventListener(LIVE_NOTIFICATION_EVENT, onNew);
  }, []);

  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const dismiss = (id: number) => setItems((cur) => cur.filter((c) => c.id !== id));
  const read = (id: number) => { void api.post(`/notifications/${id}/read`).then(refresh).catch(() => undefined); };
  const openItem = (n: Item) => { dismiss(n.id); read(n.id); if (n.link) navigate(n.link); };
  const markAll = () => { setItems([]); setOpen(false); void api.post("/notifications/read-all").then(refresh).catch(() => undefined); };
  const closeAll = () => { setItems([]); setOpen(false); };

  useEffect(() => { if (items.length < 2) setOpen(false); }, [items.length]);

  // A new notification opens the window...
  useEffect(() => { if (arrivals > 0) setMinimized(false); }, [arrivals]);
  // ...and after a quiet spell it tucks itself away (paused while the pointer or keyboard focus is on it).
  useEffect(() => {
    if (minimized || hovering || items.length === 0) return;
    const t = window.setTimeout(() => { setMinimized(true); setOpen(false); }, AUTO_MINIMIZE_MS);
    return () => window.clearTimeout(t);
  }, [minimized, hovering, items.length, arrivals, open]);

  if (!items.length) return null;

  if (minimized) {
    return (
      <div className="pointer-events-none fixed bottom-4 right-3 z-[60]">
        <button type="button" onClick={() => setMinimized(false)} aria-label={`Show ${items.length} new notification${items.length === 1 ? "" : "s"}`}
          className="notif-pop pointer-events-auto relative inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white py-2 pl-3 pr-4 text-sm font-semibold text-slate-900 shadow-xl hover:bg-slate-50">
          <span className="relative flex size-7 items-center justify-center rounded-full bg-brand-100 text-brand-700"><Bell className="size-4" aria-hidden /><span className="absolute -right-0.5 -top-0.5 size-2.5 animate-ping rounded-full bg-red-500" aria-hidden /><span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-red-600" aria-hidden /></span>
          {items.length} new
        </button>
      </div>
    );
  }

  const wrap = "notif-in pointer-events-none fixed bottom-4 right-3 z-[60] w-[min(24rem,calc(100vw-1.5rem))]";
  const hover = { onMouseEnter: () => setHovering(true), onMouseLeave: () => setHovering(false), onFocus: () => setHovering(true), onBlur: () => setHovering(false) };

  if (open) {
    return (
      <div className={wrap} aria-live="polite" {...hover}>
        <section role="dialog" aria-label="Notifications you missed" className="pointer-events-auto overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Layers className="size-4 text-brand-700" aria-hidden /> {items.length} new notifications</h2>
            <div className="flex items-center gap-1">
              <button type="button" onClick={markAll} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-slate-100"><CheckCheck className="size-3.5" aria-hidden /> Mark all read</button>
              <button type="button" aria-label="Collapse" onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronDown className="size-4" aria-hidden /></button>
              <button type="button" aria-label="Minimize" onClick={() => { setOpen(false); setMinimized(true); }} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><Minus className="size-4" aria-hidden /></button>
              <button type="button" aria-label="Close all" onClick={closeAll} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="size-4" aria-hidden /></button>
            </div>
          </header>
          <ul className="max-h-[min(26rem,60vh)] divide-y divide-slate-100 overflow-y-auto">
            {items.map((n) => (
              <li key={n.id} className="relative flex items-start gap-3 px-4 py-3 hover:bg-slate-50">
                <span className={`absolute inset-y-2 left-0 w-1 rounded-r ${notificationStyle(n.type).bar}`} aria-hidden />
                <Badge type={n.type} size="sm" />
                <button type="button" onClick={() => openItem(n)} className="min-w-0 flex-1 text-left">
                  <span className="block text-sm font-medium text-slate-900">{n.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{n.message}</span>
                  {n.created_at && <span className="mt-1 block text-xs text-slate-500">{timeAgo(n.created_at)}</span>}
                </button>
                <button type="button" aria-label={`Dismiss ${n.title}`} onClick={() => dismiss(n.id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="size-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  const top = items[0];
  const behind = items.slice(1, 3);
  return (
    <div className={`${wrap} pt-3`} aria-live="polite" {...hover}>
      <div className="relative">
        {/* Folders behind the front card: each one sits a little higher and narrower, so the pile reads as a stack. */}
        {behind.map((n, i) => (
          <div key={n.id} aria-hidden className={`notif-fold absolute inset-x-0 bottom-0 top-0 rounded-2xl border border-slate-200 bg-white shadow ${i === 0 ? "opacity-90" : "opacity-70"}`}
            style={{ transform: `translateY(-${(i + 1) * 9}px) scale(${1 - (i + 1) * 0.04})`, transformOrigin: "bottom center", zIndex: 1 - i }}>
            <span className={`absolute inset-x-6 top-0 h-1 rounded-b ${notificationStyle(n.type).bar}`} />
          </div>
        ))}
        <div className="pointer-events-auto relative z-10 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" role="status">
          <span className={`absolute inset-y-0 left-0 w-1 ${notificationStyle(top.type).bar}`} aria-hidden />
          <div className="flex items-start gap-3 p-3 pl-4">
            <Badge type={top.type} />
            <button type="button" onClick={() => openItem(top)} className="min-w-0 flex-1 text-left">
              <span className="block text-sm font-semibold text-slate-900">{top.title}</span>
              <span className="mt-0.5 line-clamp-3 block text-sm text-slate-600">{top.message}</span>
              {top.created_at && <span className="mt-1 block text-xs text-slate-500">{timeAgo(top.created_at)}</span>}
            </button>
            <span className="flex shrink-0">
              <button type="button" aria-label="Minimize" onClick={() => setMinimized(true)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Minus className="size-4" aria-hidden /></button>
              <button type="button" aria-label="Dismiss" onClick={() => dismiss(top.id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="size-4" aria-hidden /></button>
            </span>
          </div>
          {items.length > 1 && (
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2">
              <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"><Layers className="size-3.5" aria-hidden /> Show all {items.length} notifications</button>
              <button type="button" onClick={markAll} className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline">Mark all read</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The bell in the top bar. It opens a floating panel of notifications instead of a separate page. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(STEP);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: count } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: async () => (await api.get<{ count: number }>("/notifications/unread-count")).data.count,
    refetchInterval: 30_000,
  });
  const list = useQuery({
    queryKey: ["notifications", "list", limit, unreadOnly],
    enabled: open,
    queryFn: async () => (await api.get<Page<AppNotification>>("/notifications", { params: { page: 1, page_size: limit, unread_only: unreadOnly } })).data,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const markRead = useMutation({ mutationFn: (id: number) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const markAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: refresh });

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_NOTIFICATIONS_EVENT, show);
    return () => window.removeEventListener(OPEN_NOTIFICATIONS_EVENT, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const go = (n: AppNotification) => {
    if (!n.is_read) markRead.mutate(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${count ? `, ${count} unread` : ""}`}
        aria-expanded={open}
        className="relative flex size-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
      >
        <Bell className="size-5" />
        {!!count && (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">{count > 99 ? "99+" : count}</span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="fixed inset-x-2 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[26rem]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" className="size-3.5 rounded border-slate-300" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setLimit(STEP); }} /> Unread
              </label>
              <button type="button" onClick={() => markAll.mutate()} disabled={!count} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline disabled:text-slate-400 disabled:no-underline"><CheckCheck className="size-3.5" /> Mark all read</button>
            </div>
          </div>
          <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
            {list.isLoading ? <p className="p-6 text-center text-sm text-slate-500">Loading…</p>
              : list.error || !list.data ? <p className="p-6 text-center text-sm text-red-600">{errorMessage(list.error)}</p>
              : list.data.items.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">{unreadOnly ? "No unread notifications." : "No notifications yet."}</p>
              : (
                <ul className="divide-y divide-slate-100">
                  {list.data.items.map((n) => (
                    <li key={n.id}>
                      <button type="button" onClick={() => go(n)} className={`relative flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.is_read ? "" : "bg-brand-50/50"}`}>
                        {!n.is_read && <span className={`absolute inset-y-2 left-0 w-1 rounded-r ${notificationStyle(n.type).bar}`} aria-label="Unread" />}
                        <Badge type={n.type} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm text-slate-900 ${n.is_read ? "font-normal" : "font-semibold"}`}>{n.title}</span>
                          <span className="mt-0.5 block text-sm text-slate-600">{n.message}</span>
                          <span className="mt-1 block text-xs text-slate-500">{timeAgo(n.created_at)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            {list.data && list.data.total > list.data.items.length && (
              <button type="button" onClick={() => setLimit((l) => Math.min(l + STEP, 100))} className="w-full border-t border-slate-100 py-3 text-sm font-medium text-brand-700 hover:bg-slate-50">Show older</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
