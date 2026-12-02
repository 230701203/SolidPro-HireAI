import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppLayout from "@/layouts/AppLayout";
import { ACCOUNT_LINKS, NAV } from "@/layouts/navigation";
import { api } from "@/services/api";

let role = "applicant";
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role, full_name: "Jane Doe", email: "jane@gmail.com", permissions: [] }, logout: vi.fn(), hasPermission: () => true }),
}));

function Where() { return <span data-testid="where">{useLocation().pathname}</span>; }
const wrap = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/dashboard"]}><Routes><Route element={<AppLayout />}><Route path="*" element={<Where />} /></Route></Routes></MemoryRouter>
  </QueryClientProvider>);

beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(api, "get").mockResolvedValue({ data: { count: 0 } }); });

describe("profile and account links", () => {
  it("are no longer in the sidebar for any role", () => {
    for (const items of Object.values(NAV)) {
      expect(items.some((i) => i.label === "My Profile" || i.label === "Account Settings" || i.group === "Account")).toBe(false);
    }
  });

  it("applicants get My Profile and Account Settings in the name dropdown", async () => {
    role = "applicant";
    wrap();
    expect(screen.queryByRole("link", { name: "My Profile" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const menu = within(screen.getByRole("menu"));
    expect(menu.getAllByRole("menuitem").map((i) => i.textContent?.trim())).toEqual(["My Profile", "Account Settings", "Sign out"]);
    await userEvent.click(menu.getByRole("menuitem", { name: "My Profile" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/applicant/profile");
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Account Settings" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/profile");
  });

  it("shows the name and email box in the sidebar, and only a round avatar in the header", () => {
    role = "applicant";
    wrap();
    const box = within(screen.getByTestId("sidebar-user"));
    expect(box.getByText("Jane Doe")).toBeInTheDocument();
    expect(box.getByText(/@/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent(/^[A-Z]{1,2}$/);
  });

  it("staff get a single My Profile item, and Escape closes the dropdown", async () => {
    role = "employee";
    wrap();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent?.trim())).toEqual(["My Profile", "Sign out"]);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(ACCOUNT_LINKS.admin.map((l) => l.to)).toEqual(["/profile"]);
  });
});
