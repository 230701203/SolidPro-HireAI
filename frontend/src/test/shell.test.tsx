import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "@/layouts/AppLayout";
import { api } from "@/services/api";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role: "admin", full_name: "Dinesh Kumar", email: "d@solidpro.com", permissions: [] }, logout: vi.fn(), hasPermission: () => true }),
}));

const wrap = (path = "/openings") => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}><Routes><Route element={<AppLayout />}><Route path="*" element={<span>page</span>} /></Route></Routes></MemoryRouter>
  </QueryClientProvider>);

beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); vi.spyOn(api, "get").mockResolvedValue({ data: { count: 0 } }); });

describe("app shell", () => {
  it("shows the current page name at the left of the top bar", () => {
    wrap("/openings");
    expect(screen.getByTestId("page-title")).toHaveTextContent("Job Openings");
  });

  it("shows only main modules in the sidebar, with the module's pages as tabs on top", async () => {
    wrap("/openings");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: /Hiring/ })).toHaveAttribute("aria-current", "page");
    expect(within(nav).queryByText("Job Openings")).toBeNull();
    const tabs = screen.getByRole("navigation", { name: "Hiring pages" });
    expect(within(tabs).getByRole("link", { name: /Job Openings/ })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: /Applications/ })).toHaveAttribute("href", "/applications");
    expect(within(tabs).queryByRole("link", { name: /Test Schedules/ })).toBeNull();
  });

  it("keeps a module's tabs for its sub-pages, and the sidebar collapses to an icon rail that is remembered", async () => {
    const { unmount } = wrap("/analytics/compare");
    expect(within(screen.getByRole("navigation", { name: "Tests & Interviews pages" })).getByRole("link", { name: /Results/ })).toHaveAttribute("aria-current", "page");
    await userEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(localStorage.getItem("solid-hire-sidebar")).toBe("collapsed");
    expect(within(screen.getByRole("navigation", { name: "Main" })).queryByText("Hiring")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Hiring" })).toBeInTheDocument();
    unmount();

    wrap("/openings"); // a new visit starts collapsed
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(localStorage.getItem("solid-hire-sidebar")).toBe("expanded");
  });

  it("has the round avatar menu in the top bar and the name box in the sidebar", () => {
    wrap("/dashboard");
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("DK");
    expect(within(screen.getByTestId("sidebar-user")).getByText("d@solidpro.com")).toBeInTheDocument();
  });

  it("puts dark mode, calendar and chat as icons by the name at the bottom left, not in the menu or top bar", () => {
    wrap("/calendar");
    const box = screen.getByTestId("sidebar-user");
    expect(within(box).getByRole("switch", { name: "Dark mode" })).toBeInTheDocument();
    expect(within(box).getByRole("link", { name: "Calendar" })).toHaveAttribute("aria-current", "page");
    expect(within(box).getByRole("button", { name: /Messages/ })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Main" })).queryByRole("link", { name: /Calendar/ })).toBeNull();
    expect(screen.getAllByRole("switch", { name: "Dark mode" })).toHaveLength(1);
    expect(screen.getByTestId("page-title")).toHaveTextContent("Calendar");
  });
});
