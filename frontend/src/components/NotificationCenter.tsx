import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, CheckCheck, X } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { timeAgo } from "@/utils/format";
import type { AppNotification, Page } from "@/types";

/** Event the live stream fires on `window` for each notification pushed by the server. */
export const LIVE_NOTIFICATION_EVENT = "live-notification";
export interface LiveNotification { id: number; type: string; title: string; message: string; link: string | null }

const STEP = 10;

/** Pop-up cards in the corner for notifications that arrive while the app is open. Click one to open it. */
export function NotificationPopups() {
  const [items, setItems] = useState<LiveNotification[]>([]);
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    const onNew = (e: Event) => {
      const n = (e as CustomEvent<LiveNotification>).detail;
      setItems((cur) => [n, ...cur.filter((c) => c.id !== n.id)].slice(0, 3));
      window.setTimeout(() => setItems((cur) => cur.filter((c) => c.id !== n.id)), 9000);
    };
    window.addEventListener(LIVE_NOTIFICATION_EVENT, onNew);
    return () => window.removeEventListener(LIVE_NOTIFICATION_EVENT, onNew);
  }, []);

  const dismiss = (id: number) => setItems((cur) => cur.filter((c) => c.id !== id));
  const open = (n: LiveNotification) => {
    dismiss(n.id);
    void api.post(`/notifications/${n.id}/read`).then(() => qc.invalidateQueries({ queryKey: ["notifications"] })).catch(() => undefined);
    if (n.link) navigate(n.link);
  };

  if (!items.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-3 z-[60] flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className="pointer-events-auto flex items-start gap-3 rounded-xl border border-brand-200 bg-white p-3 shadow-lg" role="status">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700"><BellRing className="size-4" /></span>
          <button type="button" onClick={() => open(n)} className="min-w-0 flex-1 text-left">
            <span className="block text-sm font-medium text-slate-900">{n.title}</span>
            <span className="mt-0.5 block text-sm text-slate-600">{n.message}</span>
          </button>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(n.id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="size-4" /></button>
        </div>
      ))}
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
                      <button type="button" onClick={() => go(n)} className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.is_read ? "" : "bg-brand-50/50"}`}>
                        <span className={`mt-1 size-2 shrink-0 rounded-full ${n.is_read ? "bg-transparent" : "bg-brand-600"}`} aria-label={n.is_read ? undefined : "Unread"} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-slate-900">{n.title}</span>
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
