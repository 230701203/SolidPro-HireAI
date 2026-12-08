import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import OpeningsPage from "@/pages/recruitment/OpeningsPage";
import { ToastProvider } from "@/components/Toast";
import { api } from "@/services/api";

let canManage = true;
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role: "admin" }, hasPermission: (p: string) => (p === "manage_categories" ? canManage : true) }) }));

const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pages: 1, page_size: 15 });
const cat = { id: 1, name: "Engineering", description: null, is_internship: false, is_active: true, openings_count: 1 };
const opening = { id: 3, title: "Python Developer", category_name: "Engineering", employment_type: "full_time", work_mode: "onsite", status: "published", is_open: true, deadline: null, applications_count: 0, pending_count: 0, assignees: [] };

beforeEach(() => { vi.restoreAllMocks(); canManage = true; });
const mount = (path = "/openings") => {
  vi.spyOn(api, "get").mockImplementation(async (url: string) => ({ data: url.includes("categories") ? [cat] : page([opening]) }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><MemoryRouter initialEntries={[path]}><Routes><Route path="/openings" element={<OpeningsPage />} /></Routes></MemoryRouter></ToastProvider></QueryClientProvider>);
};

describe("Job openings page", () => {
  it("switches between openings and categories on one page", async () => {
    mount();
    expect(await screen.findByText("Python Developer")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Categories" }));
    expect(await screen.findByRole("button", { name: /Add category/ })).toBeInTheDocument();
    expect(screen.getByText("Standard")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Openings" }));
    expect(await screen.findByText("Python Developer")).toBeInTheDocument();
  });

  it("opens straight on categories from the old link, and hides the tab without permission", async () => {
    mount("/openings?view=categories");
    expect(await screen.findByRole("button", { name: /Add category/ })).toBeInTheDocument();
  });

  it("without the categories permission there is no Categories tab", async () => {
    canManage = false;
    mount("/openings?view=categories");
    expect(await screen.findByText("Python Developer")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Categories" })).toBeNull();
  });
});
