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

  it("keeps collapsible groups, and the sidebar collapses to an icon rail that is remembered", async () => {
    const { unmount } = wrap("/openings");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("button", { name: /Hiring/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(nav).getByText("Job Openings")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(localStorage.getItem("solid-hire-sidebar")).toBe("collapsed");
    expect(within(screen.getByRole("navigation", { name: "Main" })).queryByText("Job Openings")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "Job Openings" })).toBeInTheDocument();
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
});
