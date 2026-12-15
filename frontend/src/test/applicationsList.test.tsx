import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ApplicationsPage from "@/pages/recruitment/ApplicationsPage";
import { api } from "@/services/api";

const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pages: 1, page_size: 15 });
beforeEach(() => vi.restoreAllMocks());

describe("Applications page", () => {
  it("groups the same list by applicant without leaving the page", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url: string) => url === "/applicants"
      ? { data: page([{ candidate_id: 5, full_name: "Jane Doe", email: "j@x.com", mobile: null, city: "Pune", highest_qualification: "BE", applications_count: 2, created_at: "2026-11-01T00:00:00Z" }]) }
      : { data: page([{ id: 1, candidate_name: "Sam Roe", candidate_email: "s@x.com", opening_title: "Python Developer", category_name: "Eng", status: "submitted", submitted_at: "2026-11-02T00:00:00Z", referred_by: null }]) });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={["/applications"]}><Routes><Route path="/applications" element={<ApplicationsPage />} /></Routes></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText("Sam Roe")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Group by applicant" }));
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jane Doe" })).toHaveAttribute("href", "/applicants/5");
    await userEvent.click(screen.getByRole("checkbox", { name: "Group by applicant" }));
    expect(await screen.findByText("Sam Roe")).toBeInTheDocument();
  });
});
