import type { CalendarEvent } from "@/types";

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day as YYYY-MM-DD (the key events are grouped by). */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** 42 days (six weeks, Monday first) that cover the month containing `anchor`. */
export function monthGrid(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
}

/** Start and end as local Dates. All-day events carry a plain YYYY-MM-DD that must not be shifted by the time zone. */
export function eventTimes(e: CalendarEvent): { start: Date; end: Date } {
  if (e.all_day) {
    const [y, m, d] = e.start.slice(0, 10).split("-").map(Number);
    const day = new Date(y, m - 1, d);
    return { start: day, end: day };
  }
  return { start: new Date(e.start), end: new Date(e.end) };
}

/** Every local day the event touches (a test window can span several). An end exactly at midnight does not spill into the next day. */
export function eventDays(e: CalendarEvent): string[] {
  const { start, end } = eventTimes(e);
  const last = !e.all_day && end > start ? new Date(end.getTime() - 1) : end;
  const days: string[] = [];
  for (let d = startOfDay(start), n = 0; d <= last && n < 70; d = addDays(d, 1), n++) days.push(dayKey(d));
  return days;
}

export function groupByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>();
  for (const e of events) for (const k of eventDays(e)) map.set(k, [...(map.get(k) ?? []), e]);
  for (const list of map.values()) list.sort((a, b) => Number(!!b.all_day) - Number(!!a.all_day) || eventTimes(a).start.getTime() - eventTimes(b).start.getTime());
  return map;
}

export const timeLabel = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "10:30 AM to 11:15 AM", "All day", or for a multi-day window "Opens 1 Dec, 10:00 AM · closes 3 Dec, 6:00 PM". */
export function whenLabel(e: CalendarEvent, day: string): string {
  if (e.all_day) return "All day";
  const { start, end } = eventTimes(e);
  if (dayKey(start) === dayKey(end)) return `${timeLabel(start)} to ${timeLabel(end)}`;
  const dm = (d: Date) => d.toLocaleDateString([], { day: "numeric", month: "short" });
  if (day === dayKey(start)) return `Opens ${timeLabel(start)} · closes ${dm(end)}, ${timeLabel(end)}`;
  if (day === dayKey(end)) return `Open since ${dm(start)} · closes ${timeLabel(end)}`;
  return `Open all day (${dm(start)} to ${dm(end)})`;
}
