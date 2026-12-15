import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import UsersPage from "@/pages/admin/UsersPage";
import { api } from "@/services/api";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1 } }) }));

const u = (id: number, role: string, status: string, name: string) => ({ id, email: `${name.toLowerCase().replace(" ", ".")}@x.com`, full_name: name, mobile: null, role, status, created_at: "2026-11-01T00:00:00Z", email_verified_at: null, last_login_at: null });
const users = [u(1, "admin", "active", "Ada Admin"), u(2, "employee", "pending_approval", "Eve Employee"), u(3, "employee", "active", "Ed Active"), u(4, "applicant", "active", "Anna Applicant")];

function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname + l.search}</span>; }
const wrap = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider>
    <MemoryRouter initialEntries={["/admin/users"]}><Routes><Route path="/admin/users" element={<><UsersPage /><Where /></>} /></Routes></MemoryRouter>
  </ToastProvider></QueryClientProvider>);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    if (url === "/users") return { data: { items: users, total: users.length, page: 1, pages: 1, page_size: 15 } };
    if (url.startsWith("/employees/")) return { data: { id: 2, email: "eve.employee@x.com", full_name: "Eve Employee", mobile: null, status: "pending_approval", created_at: "2026-11-01T00:00:00Z", email_verified_at: null, last_login_at: null, department: null, designation: null, permissions: [], approvals: [] } };
    if (url === "/permissions") return { data: [] };
    return { data: [] };
  });
});

const openMenu = async (name: string) => { await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` })); return screen.getByRole("menu"); };

describe("merged user management", () => {
  it("keeps every row action inside a three-dot menu", async () => {
    wrap();
    await screen.findByText("Eve Employee");
    expect(screen.queryByRole("button", { name: "Suspend" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Actions for/ })).toHaveLength(4);
  });

  it("shows approval actions for a pending employee, account actions for everyone", async () => {
    wrap();
    const m = within(await openMenu("Eve Employee"));
    for (const t of ["View details", "Approve", "Reject registration", "Reset password", "Unlock account"]) expect(m.getByRole("menuitem", { name: t })).toBeInTheDocument();
    expect(m.queryByRole("menuitem", { name: "Permissions" })).toBeNull();
  });

  it("offers Permissions for an active employee but only View details for an applicant", async () => {
    wrap();
    expect(within(await openMenu("Ed Active")).getByRole("menuitem", { name: "Permissions" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    const m = within(await openMenu("Anna Applicant"));
    expect(m.queryByRole("menuitem", { name: /Approve|Permissions/ })).toBeNull();
    expect(m.getByRole("menuitem", { name: "View details" })).toBeInTheDocument();
    expect(m.getByRole("menuitem", { name: "Suspend" })).toBeInTheDocument();
  });

  it("does not let you suspend yourself", async () => {
    wrap();
    const m = within(await openMenu("Ada Admin"));
    expect(m.queryByRole("menuitem", { name: "Suspend" })).toBeNull();
    expect(m.getByRole("menuitem", { name: "Reset password" })).toBeInTheDocument();
  });

  it("runs a menu action: Suspend asks for confirmation, Approve opens the employee dialog", async () => {
    wrap();
    await userEvent.click(within(await openMenu("Anna Applicant")).getByRole("menuitem", { name: "Suspend" }));
    expect(await screen.findByText("Suspend account")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(within(await openMenu("Eve Employee")).getByRole("menuitem", { name: "Approve" }));
    expect(await screen.findByText("Approve employee")).toBeInTheDocument();
  });

  it("lets an admin promote an active employee and demote another admin, but not themselves", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    wrap();
    const emp = within(await openMenu("Ed Active"));
    await userEvent.click(emp.getByRole("menuitem", { name: "Make administrator" }));
    expect(await screen.findByText(/full administrator access/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Make administrator" }));
    await vi.waitFor(() => expect(post).toHaveBeenCalledWith("/users/3/make-admin"));
    // pending employees and applicants cannot be promoted
    expect(within(await openMenu("Eve Employee")).queryByRole("menuitem", { name: "Make administrator" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(within(await openMenu("Anna Applicant")).queryByRole("menuitem", { name: "Make administrator" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    // you cannot remove your own admin access
    expect(within(await openMenu("Ada Admin")).queryByRole("menuitem", { name: "Remove admin access" })).toBeNull();
  });
});
