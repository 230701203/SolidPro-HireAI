import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, Link } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "@/layouts/AppLayout";
import { api } from "@/services/api";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role: "applicant", full_name: "Jane Doe", email: "jane@gmail.com", permissions: [] }, logout: vi.fn(), hasPermission: () => true }),
}));

function Page() {
  const p = useLocation().pathname;
  return <div><span data-testid="where">{p}</span><Link to="/a">to a</Link><Link to="/b">to b</Link></div>;
}
const wrap = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/start"]}><Routes><Route element={<AppLayout />}><Route path="*" element={<Page />} /></Route></Routes></MemoryRouter>
  </QueryClientProvider>);
const back = () => screen.queryByRole("link", { name: "Go back to the previous page" });
const where = () => screen.getByTestId("where").textContent;

beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(api, "get").mockResolvedValue({ data: { count: 0 } }); });

describe("Back button", () => {
  it("is hidden on the first page, then returns through the pages visited without bouncing between two", async () => {
    wrap();
    expect(back()).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "to a" }));
    await userEvent.click(screen.getByRole("link", { name: "to b" }));
    expect(where()).toBe("/b");
    await userEvent.click(back()!);
    expect(where()).toBe("/a");
    await userEvent.click(back()!);
    expect(where()).toBe("/start"); // not /b again
    expect(back()).not.toBeInTheDocument();
  });

  it("keeps hidden form controls inside the scrolling content area (they once made the page scroll by themselves)", () => {
    wrap();
    // sr-only controls are absolutely positioned; without a positioned parent they escape the scroll area,
    // add blank space under the page and make the browser jump to them when focused.
    expect(screen.getByRole("main")).toHaveClass("relative");
  });
});
