import { act, render, screen } from "@testing-library/react";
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
});
