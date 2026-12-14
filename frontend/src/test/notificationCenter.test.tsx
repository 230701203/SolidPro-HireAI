import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_NOTIFICATION_EVENT, NotificationBell, NotificationPopups } from "@/components/NotificationCenter";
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
});
