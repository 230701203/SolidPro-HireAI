import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "@/components/ui";
import { addDays, dayKey, eventTimes, groupByDay, monthGrid, whenLabel } from "@/utils/calendar";
import { humanize } from "@/utils/format";
import type { CalendarEvent, CalendarKind } from "@/types";

const KINDS: Record<CalendarKind, { label: string; chip: string; dot: string }> = {
  test: { label: "Online tests", chip: "bg-blue-50 text-blue-700", dot: "bg-blue-500" },
  interview: { label: "Interviews", chip: "bg-purple-50 text-purple-700", dot: "bg-purple-500" },
  deadline: { label: "Application deadlines", chip: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  reschedule: { label: "Reschedule requests", chip: "bg-red-50 text-red-700", dot: "bg-red-500" },
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function CalendarPage() {
  const { user } = useAuth();
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(dayKey(today));
  const [hidden, setHidden] = useState<Set<CalendarKind>>(new Set());
  const grid = useMemo(() => monthGrid(cursor), [cursor]);
  const kinds = (user?.role === "applicant" ? ["test", "interview"] : ["test", "interview", "deadline", "reschedule"]) as CalendarKind[];

  const range = { start: grid[0].toISOString(), end: addDays(grid[41], 1).toISOString() };
  const q = useQuery({
    queryKey: ["calendar", range.start, range.end],
    queryFn: async () => (await api.get<CalendarEvent[]>("/calendar", { params: range })).data,
  });
  const byDay = useMemo(() => groupByDay((q.data ?? []).filter((e) => !hidden.has(e.kind))), [q.data, hidden]);
  const dayEvents = byDay.get(selected) ?? [];
  const monthTitle = cursor.toLocaleDateString([], { month: "long", year: "numeric" });
  const go = (delta: number) => {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
    setCursor(next);
    setSelected(dayKey(next.getMonth() === today.getMonth() && next.getFullYear() === today.getFullYear() ? today : next));
  };
  const toggle = (k: CalendarKind) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const selectedDate = new Date(`${selected}T00:00:00`);

  return (
    <>
      <PageHeader title="Calendar" description={user?.role === "applicant" ? "Your test windows and interviews." : "Test windows, interviews, reschedule requests and application deadlines."} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft className="size-4" /></Button>
          <Button variant="secondary" size="sm" aria-label="Next month" onClick={() => go(1)}><ChevronRight className="size-4" /></Button>
          <Button variant="secondary" size="sm" onClick={() => { setCursor(new Date(today.getFullYear(), today.getMonth(), 1)); setSelected(dayKey(today)); }}>Today</Button>
        </div>
        <h2 className="min-w-40 text-lg font-semibold text-slate-900" aria-live="polite">{monthTitle}</h2>
        <div className="ml-auto flex flex-wrap gap-3" role="group" aria-label="Show on calendar">
          {kinds.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-700">
              <input type="checkbox" checked={!hidden.has(k)} onChange={() => toggle(k)} />
              <span className={`size-2.5 rounded-full ${KINDS[k].dot}`} aria-hidden />{KINDS[k].label}
            </label>
          ))}
        </div>
      </div>
      {q.error && <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-500">
            {WEEKDAYS.map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7" role="grid" aria-label={monthTitle} aria-busy={q.isLoading}>
            {grid.map((d) => {
              const k = dayKey(d);
              const list = byDay.get(k) ?? [];
              const inMonth = d.getMonth() === cursor.getMonth();
              const isToday = k === dayKey(today);
              const isSel = k === selected;
              return (
                <button key={k} type="button" role="gridcell" aria-selected={isSel} onClick={() => setSelected(k)}
                  aria-label={`${d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}, ${list.length} ${list.length === 1 ? "event" : "events"}`}
                  className={`min-h-16 border-b border-r border-slate-100 p-1 text-left align-top sm:min-h-24 ${inMonth ? "" : "bg-slate-50/60 text-slate-400"} ${isSel ? "ring-2 ring-inset ring-brand-600" : "hover:bg-slate-50"}`}>
                  <span className={`inline-flex size-6 items-center justify-center rounded-full text-xs ${isToday ? "bg-brand-600 font-semibold text-white" : inMonth ? "text-slate-700" : ""}`}>{d.getDate()}</span>
                  <span className="mt-1 hidden space-y-0.5 sm:block">
                    {list.slice(0, 3).map((e) => (
                      <span key={e.id} className={`block truncate rounded px-1 py-0.5 text-[11px] leading-tight ${KINDS[e.kind].chip}`}>
                        {!e.all_day && dayKey(eventTimes(e).start) === k ? `${eventTimes(e).start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} ` : ""}{e.title}
                      </span>
                    ))}
                    {list.length > 3 && <span className="block px-1 text-[11px] text-slate-500">+{list.length - 3} more</span>}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                    {list.slice(0, 4).map((e) => <span key={e.id} className={`size-1.5 rounded-full ${KINDS[e.kind].dot}`} />)}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
        <Card className="p-4">
          <h3 className="mb-3 font-semibold text-slate-900">{selectedDate.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h3>
          {q.isLoading ? <Spinner /> : dayEvents.length === 0 ? <EmptyState title="Nothing scheduled" description="No events on this day." /> : (
            <ul className="space-y-3">
              {dayEvents.map((e) => (
                <li key={e.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${KINDS[e.kind].chip}`}>{KINDS[e.kind].label.replace(/s$/, "")}</span>
                    {e.status && e.kind !== "deadline" && <Badge tone={e.status === "cancelled" || e.status === "expired" ? "slate" : "blue"}>{humanize(e.status)}</Badge>}
                  </div>
                  <p className="mt-2 text-sm font-medium text-slate-900">{e.title}</p>
                  {e.subtitle && <p className="text-xs text-slate-600">{e.subtitle}</p>}
                  <p className="mt-1 text-xs text-slate-500">{whenLabel(e, selected)}{e.detail ? ` · ${e.detail}` : ""}</p>
                  {e.link && <Link to={e.link} className="mt-2 inline-block text-xs font-medium text-brand-700 hover:underline">Open</Link>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
