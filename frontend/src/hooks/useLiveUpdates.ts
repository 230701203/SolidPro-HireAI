import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/Toast";

interface Pushed {
  items: { id: number; type: string; title: string; message: string; link: string | null }[];
  unread: number;
}

/**
 * Keeps an open page current without a manual refresh. The server pushes an event the moment a new notification
 * exists for this user (an applicant finished a test, a result was released, ...). We then show a toast and refetch
 * every query on screen, so lists, counts and dashboards update in place. If the connection drops the browser
 * reconnects by itself and we refetch once more to catch anything missed in the gap.
 */
export function useLiveUpdates(enabled = true) {
  const qc = useQueryClient();
  const toast = useToast();
  const toastRef = useRef(toast); // keep the connection open across renders even if the toast object changes
  toastRef.current = toast;

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const es = new EventSource("/api/notifications/stream", { withCredentials: true });
    let dropped = false;

    es.addEventListener("notification", (e) => {
      let data: Pushed;
      try { data = JSON.parse((e as MessageEvent).data) as Pushed; } catch { return; }
      const first = data.items[0];
      if (first) toastRef.current.success(data.items.length > 1 ? `${first.title} (+${data.items.length - 1} more)` : first.title);
      void qc.invalidateQueries();
    });
    es.onerror = () => { dropped = true; };
    es.onopen = () => {
      if (dropped) { dropped = false; void qc.invalidateQueries(); }
    };
    return () => es.close();
  }, [enabled, qc]);
}
