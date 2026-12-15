import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LIVE_NOTIFICATION_EVENT, type LiveNotification } from "@/components/NotificationCenter";

interface Pushed {
  items: LiveNotification[];
  unread: number;
}

/**
 * Keeps an open page current without a manual refresh. The server pushes an event the moment a new notification
 * exists for this user (an applicant finished a test, a result was released, ...). We then show a pop-up and refetch
 * every query on screen, so lists, counts and dashboards update in place. If the connection drops the browser
 * reconnects by itself and we refetch once more to catch anything missed in the gap.
 */
export function useLiveUpdates(enabled = true) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const es = new EventSource("/api/notifications/stream", { withCredentials: true });
    let dropped = false;

    es.addEventListener("notification", (e) => {
      let data: Pushed;
      try { data = JSON.parse((e as MessageEvent).data) as Pushed; } catch { return; }
      for (const n of data.items) window.dispatchEvent(new CustomEvent(LIVE_NOTIFICATION_EVENT, { detail: n }));
      void qc.invalidateQueries();
    });
    es.addEventListener("chat", () => { void qc.invalidateQueries({ queryKey: ["chat"] }); });
    es.onerror = () => { dropped = true; };
    es.onopen = () => {
      if (dropped) { dropped = false; void qc.invalidateQueries(); }
    };
    return () => es.close();
  }, [enabled, qc]);
}
