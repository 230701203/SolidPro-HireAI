import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import { api } from "@/services/api";
import ActivityLogsPage from "@/pages/admin/ActivityLogsPage";

const empty = { items: [], total: 0, page: 1, pages: 1, page_size: 20 };

describe("Activity logs", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the audit log and email delivery as two tabs of one page", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: empty });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/admin/logs"]}><ToastProvider><ActivityLogsPage /></ToastProvider></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByRole("tab", { name: "Audit log", selected: true })).toBeInTheDocument();
    expect(await screen.findByLabelText("Search audit logs")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Email delivery" }));
    expect(await screen.findByLabelText("Filter by delivery status")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Email delivery", selected: true })).toBeInTheDocument();
  });

  it("opens straight on the email tab from ?tab=email", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: empty });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/admin/logs?tab=email"]}><ToastProvider><ActivityLogsPage /></ToastProvider></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByLabelText("Filter by delivery status")).toBeInTheDocument();
  });
});
