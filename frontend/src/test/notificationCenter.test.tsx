import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_MINIMIZE_MS, LIVE_NOTIFICATION_EVENT, NotificationBell, OPEN_NOTIFICATIONS_EVENT, NotificationPopups } from "@/components/NotificationCenter";
import { api } from "@/services/api";

const mk = (id: number, o = {}) => ({ id, type: "t", title: `Title ${id}`, message: "msg", link: "/x", is_read: false, created_at: new Date().toISOString(), ...o });

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><NotificationBell /><NotificationPopups /></MemoryRouter></QueryClientProvider>);
}

describe("notification centre", () => {
  beforeEach(() => {
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url.endsWith("unread-count")) return { data: { count: 2 } } as never;
      return { data: { items: [mk(1), mk(2, { is_read: true })], total: 2, page: 1, pages: 1, page_size: 10 } } as never;
    });
    vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it("opens a floating panel from the bell instead of a separate page", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: /notifications, 2 unread/i }));
    expect(await screen.findByRole("dialog", { name: "Notifications" })).toBeInTheDocument();
    expect(await screen.findByText("Title 1")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the panel when asked from elsewhere (the dashboard's unread link)", async () => {
    setup();
    act(() => { window.dispatchEvent(new Event(OPEN_NOTIFICATIONS_EVENT)); });
    expect(await screen.findByRole("dialog", { name: "Notifications" })).toBeInTheDocument();
  });

  it("pops up a card when a live notification arrives, and dismisses it", async () => {
    const user = userEvent.setup();
    setup();
    act(() => { window.dispatchEvent(new CustomEvent(LIVE_NOTIFICATION_EVENT, { detail: { id: 9, type: "t", title: "Assessment completed", message: "Asha finished", link: "/x" } })); });
    expect(screen.getByText("Assessment completed")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Assessment completed")).not.toBeInTheDocument();
  });

  it("shows everything missed while away as a stack after signing in, fans it out, and opens one", async () => {
    sessionStorage.clear();
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url.endsWith("unread-count")) return { data: { count: 3 } } as never;
      return { data: { items: [mk(3, { type: "result_released" }), mk(2), mk(1)], total: 3, page: 1, pages: 1, page_size: 50 } } as never;
    });
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NotificationPopups userId={5} /></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText("Title 3")).toBeVisible(); // newest in front
    expect(screen.queryByText("Title 1")).toBeNull(); // the rest are folders behind it
    await user.click(screen.getByRole("button", { name: /Show all 3 notifications/ }));
    const list = within(screen.getByRole("dialog", { name: "Notifications you missed" }));
    expect(list.getAllByRole("listitem")).toHaveLength(3);
    await user.click(list.getByRole("button", { name: "Dismiss Title 2" }));
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    await user.click(list.getByRole("button", { name: "Mark all read" }));
    expect(api.post).toHaveBeenCalledWith("/notifications/read-all");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not show the catch-up stack again on a reload within the same sign-in", async () => {
    sessionStorage.setItem("notif-catchup-5", "1");
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NotificationPopups userId={5} /></MemoryRouter></QueryClientProvider>);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("status")).toBeNull();
  });

  const live = (id: number, title: string) => act(() => { window.dispatchEvent(new CustomEvent(LIVE_NOTIFICATION_EVENT, { detail: { id, type: "t", title, message: "m", link: null } })); });

  it("can be minimised to a pill and reopened from it", async () => {
    const user = userEvent.setup();
    setup();
    live(11, "First one");
    await user.click(screen.getByRole("button", { name: "Minimize" }));
    expect(screen.queryByText("First one")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show 1 new notification" }));
    expect(screen.getByText("First one")).toBeVisible();
  });

  it("opens by itself for a new notification and tucks itself away after a quiet spell", () => {
    vi.useFakeTimers();
    try {
      setup();
      live(21, "Arrived");
      expect(screen.getByText("Arrived")).toBeVisible();
      act(() => { vi.advanceTimersByTime(AUTO_MINIMIZE_MS - 100); });
      expect(screen.getByText("Arrived")).toBeVisible();
      act(() => { vi.advanceTimersByTime(200); });
      expect(screen.queryByText("Arrived")).toBeNull();
      expect(screen.getByRole("button", { name: "Show 1 new notification" })).toBeVisible();
      live(22, "Another"); // a new one pops it open again
      expect(screen.getByText("Another")).toBeVisible();
    } finally { vi.useRealTimers(); }
  });

  it("does not minimise while the pointer is on the window", () => {
    vi.useFakeTimers();
    try {
      setup();
      live(31, "Reading this");
      fireEvent.mouseEnter(screen.getByRole("status").parentElement!.parentElement!);
      act(() => { vi.advanceTimersByTime(AUTO_MINIMIZE_MS * 3); });
      expect(screen.getByText("Reading this")).toBeVisible();
      fireEvent.mouseLeave(screen.getByRole("status").parentElement!.parentElement!);
      act(() => { vi.advanceTimersByTime(AUTO_MINIMIZE_MS + 100); });
      expect(screen.queryByText("Reading this")).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
