import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CalendarPage from "@/pages/CalendarPage";
import { ToastProvider } from "@/components/Toast";
import { api } from "@/services/api";
import { dayKey, eventDays, monthGrid, whenLabel } from "@/utils/calendar";
import type { CalendarEvent, CalendarNote } from "@/types";

let role = "admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role } }) }));

const ev = (o: Partial<CalendarEvent>): CalendarEvent => ({ id: "x", kind: "test", title: "T", subtitle: null, start: "", end: "", all_day: false, status: null, link: null, detail: null, ...o });
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

describe("calendar date helpers", () => {
  it("builds six Monday-first weeks around the month", () => {
    const g = monthGrid(new Date(2026, 11, 15)); // December 2026 starts on a Tuesday
    expect(g).toHaveLength(42);
    expect(dayKey(g[0])).toBe("2026-11-30");
    expect(g[0].getDay()).toBe(1);
    expect(g.some((d) => dayKey(d) === "2026-12-31")).toBe(true);
  });

  it("spreads a multi-day window over every local day it touches, and ends at midnight do not spill over", () => {
    expect(eventDays(ev({ start: local(2026, 12, 1, 10), end: local(2026, 12, 3, 18) }))).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(eventDays(ev({ start: local(2026, 12, 1, 10), end: local(2026, 12, 2, 0) }))).toEqual(["2026-12-01"]);
    expect(eventDays(ev({ start: local(2026, 12, 5, 9), end: local(2026, 12, 5, 9, 45) }))).toEqual(["2026-12-05"]);
  });

  it("keeps an all-day deadline on its own date regardless of time zone", () => {
    expect(eventDays(ev({ all_day: true, start: "2026-12-05", end: "2026-12-05" }))).toEqual(["2026-12-05"]);
    expect(whenLabel(ev({ all_day: true, start: "2026-12-05", end: "2026-12-05" }), "2026-12-05")).toBe("All day");
  });

  it("describes where in a multi-day window a day falls", () => {
    const e = ev({ start: local(2026, 12, 1, 10), end: local(2026, 12, 3, 18) });
    expect(whenLabel(e, "2026-12-01")).toMatch(/^Opens/);
    expect(whenLabel(e, "2026-12-02")).toMatch(/^Open all day/);
    expect(whenLabel(e, "2026-12-03")).toMatch(/^Open since/);
  });
});

describe("calendar page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 12)); // 2 Dec 2026
    role = "admin";
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  const events = [
    ev({ id: "test-1", kind: "test", title: "Test: Jane Doe", subtitle: "Python Developer", start: local(2026, 12, 2, 10), end: local(2026, 12, 2, 15), status: "invited", link: "/schedules/1", detail: "45 minutes" }),
    ev({ id: "interview-2", kind: "interview", title: "Interview: Jane Doe", subtitle: "Python Developer", start: local(2026, 12, 9, 11), end: local(2026, 12, 9, 11, 45), status: "scheduled", link: "/interviews/2" }),
    ev({ id: "deadline-3", kind: "deadline", title: "Applications close: Python Developer", subtitle: "Chennai", start: "2026-12-2", end: "2026-12-2", all_day: true, status: "published", link: "/openings/3" }),
  ];
  let notes: CalendarNote[] = [];
  const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><MemoryRouter><CalendarPage /></MemoryRouter></ToastProvider></QueryClientProvider>);
  const wrap = (initial: CalendarNote[] = []) => {
    notes = initial;
    vi.spyOn(api, "get").mockImplementation(async (url: string) => ({ data: url.includes("/notes") ? notes : events }));
    return mount();
  };

  it("shows today's events in the day panel with links", async () => {
    wrap();
    expect(await screen.findByRole("heading", { name: /Wednesday.*\b2\b.*2026/ })).toBeInTheDocument();
    const panel = screen.getByRole("heading", { name: /Wednesday.*2026/ }).parentElement as HTMLElement;
    expect(await within(panel).findByText("Test: Jane Doe")).toBeInTheDocument();
    expect(within(panel).getByText("Applications close: Python Developer")).toBeInTheDocument();
    expect(within(panel).getByText("All day")).toBeInTheDocument();
    expect(within(panel).getAllByRole("link", { name: "Open" }).map((a) => a.getAttribute("href"))).toEqual(["/openings/3", "/schedules/1"]);
  });

  it("selects another day and hides a type with its checkbox", async () => {
    wrap();
    await screen.findByText("Test: Jane Doe");
    await userEvent.click(screen.getByRole("gridcell", { name: /December 9.*1 event/ }));
    expect(await screen.findByRole("heading", { name: /Wednesday.*\b9\b.*2026/ })).toBeInTheDocument();
    expect(screen.getAllByText("Interview: Jane Doe").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("checkbox", { name: /Interviews/ }));
    expect(screen.getByRole("gridcell", { name: /December 9.*0 events/ })).toBeInTheDocument();
  });

  it("moves between months and refetches for the new range", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({ data: [] });
    mount();
    await screen.findByText("December 2026");
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(await screen.findByText("January 2027")).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(4); // events + notes, for each month
    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(await screen.findByText("December 2026")).toBeInTheDocument();
  });

  it("applicants only get the test and interview filters", async () => {
    role = "applicant";
    wrap();
    await screen.findByText("Test: Jane Doe");
    expect(screen.queryByRole("checkbox", { name: /deadlines/i })).toBeNull();
    expect(screen.getByRole("checkbox", { name: /Online tests/ })).toBeInTheDocument();
  });

  it("writes a note on the selected day, shows it, and deletes it", async () => {
    wrap();
    const post = vi.spyOn(api, "post").mockImplementation(async (_u: string, body: unknown) => {
      const b = body as { note_date: string; body: string };
      notes = [{ id: 7, note_date: b.note_date, body: b.body, created_at: "2026-12-02T10:00:00Z", is_public: false, is_mine: true, author_name: "Me" }];
      return { data: notes[0] };
    });
    const del = vi.spyOn(api, "delete").mockImplementation(async () => { notes = []; return { data: null }; });
    await screen.findByText("Test: Jane Doe");
    const box = screen.getByRole("textbox", { name: "Write a note for this day" });
    expect(screen.getByRole("button", { name: "Add note" })).toBeDisabled();
    await userEvent.type(box, "Follow up with Jane");
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(post).toHaveBeenCalledWith("/calendar/notes", { note_date: "2026-12-02", body: "Follow up with Jane", is_public: false });
    expect(await screen.findByText("Follow up with Jane")).toBeInTheDocument();
    expect(screen.getByLabelText("Has a note")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete note" }));
    expect(del).toHaveBeenCalledWith("/calendar/notes/7");
    await vi.waitFor(() => expect(screen.queryByText("Follow up with Jane")).toBeNull());
  });

  it("edits an existing note in place, and can cancel", async () => {
    wrap([{ id: 7, note_date: "2026-12-02", body: "Follow up with Jane", created_at: "2026-12-02T10:00:00Z", is_public: false, is_mine: true, author_name: "Me" }]);
    const patch = vi.spyOn(api, "patch").mockImplementation(async (_u: string, body: unknown) => {
      notes = [{ ...notes[0], body: (body as { body: string }).body }];
      return { data: notes[0] };
    });
    await screen.findByText("Follow up with Jane");
    await userEvent.click(screen.getByRole("button", { name: "Edit note" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Follow up with Jane")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Edit note" }));
    const box = screen.getByRole("textbox", { name: "Edit note" });
    expect(box).toHaveValue("Follow up with Jane");
    await userEvent.clear(box);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(box, "Call Jane on Monday");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(patch).toHaveBeenCalledWith("/calendar/notes/7", { body: "Call Jane on Monday", is_public: false });
    expect(await screen.findByText("Call Jane on Monday")).toBeInTheDocument();
  });

  it("lets admins and employees post a public note, and applicants cannot", async () => {
    wrap();
    const post = vi.spyOn(api, "post").mockImplementation(async (_u: string, body: unknown) => {
      const b = body as { note_date: string; body: string; is_public: boolean };
      notes = [{ id: 8, note_date: b.note_date, body: b.body, created_at: "2026-12-02T10:00:00Z", is_public: b.is_public, is_mine: true, author_name: "Me" }];
      return { data: notes[0] };
    });
    await screen.findByText("Test: Jane Doe");
    await userEvent.type(screen.getByLabelText("Write a note for this day"), "Panel on Friday");
    await userEvent.click(screen.getByRole("checkbox", { name: /Post as public/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(post).toHaveBeenCalledWith("/calendar/notes", expect.objectContaining({ body: "Panel on Friday", is_public: true }));
    expect(await screen.findByText(/Public/)).toBeInTheDocument();
  });

  it("shows a colleague's public note with its author and only lets an admin remove it", async () => {
    wrap([{ id: 9, note_date: "2026-12-02", body: "Office closed at 3pm", created_at: "2026-12-02T10:00:00Z", is_public: true, is_mine: false, author_name: "Priya Nair" }]);
    expect(await screen.findByText("Office closed at 3pm")).toBeInTheDocument();
    expect(screen.getByText(/posted by Priya Nair/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit note" })).toBeNull(); // not yours to edit
    expect(screen.getByRole("button", { name: "Delete note" })).toBeInTheDocument(); // admins moderate
  });

  it("does not offer public notes to applicants", async () => {
    role = "applicant";
    wrap();
    await screen.findByText("Test: Jane Doe");
    expect(screen.queryByRole("checkbox", { name: /Post as public/ })).toBeNull();
    expect(screen.getByText("Only you can see this note.")).toBeInTheDocument();
  });
});
