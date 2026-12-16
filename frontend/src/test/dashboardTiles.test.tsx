import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "@/pages/DashboardPage";
import { api } from "@/services/api";

let auth: { user: { role: string; full_name: string }; hasPermission: (p: string) => boolean };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/components/DashboardAnalytics", () => ({ default: () => null }));
vi.mock("@/components/NotificationCenter", () => ({ OPEN_NOTIFICATIONS_EVENT: "open-notifications" }));

const show = (data: unknown) => {
  vi.spyOn(api, "get").mockResolvedValue({ data } as never);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>);
};
const href = async (label: RegExp) => (await screen.findByText(label)).closest("a")?.getAttribute("href") ?? null;
afterEach(() => vi.restoreAllMocks());

describe("Dashboard tiles open the matching list", () => {
  it("applicant tiles all link to their own filtered applications", async () => {
    auth = { user: { role: "applicant", full_name: "Asha" }, hasPermission: () => false };
    show({ role: "applicant", member_since: "2026-01-01", profile_completion: 100, profile_missing: [], unread_notifications: 0, stats: { total_applications: 4, under_review: 1, approved: 1, shortlisted: 1, rejected: 1 } });
    expect(await href(/^In progress$/)).toBe("/my-applications?status=submitted,under_review,info_requested");
    expect(await href(/^Approved$/)).toBe("/my-applications?status=approved");
    expect(await href(/Shortlisted \/ selected/)).toBe("/my-applications?status=shortlisted,selected");
    expect(await href(/^Not selected$/)).toBe("/my-applications?status=rejected");
  });

  it("employee tiles filter the applications list, and are plain tiles without the permission", async () => {
    auth = { user: { role: "employee", full_name: "Eve" }, hasPermission: (p) => p === "review_applications" };
    const stats = { assigned_openings: 2, assigned_applicants: 5, pending_reviews: 3, approved: 1, shortlisted: 1 };
    show({ role: "employee", unread_notifications: 0, stats });
    expect(await href(/^Pending reviews$/)).toBe("/applications?status=submitted,under_review,info_requested");
    expect(await href(/^Approved$/)).toBe("/applications?status=approved");
    expect(await href(/^Shortlisted$/)).toBe("/applications?status=shortlisted,selected");
  });

  it("employees without review access do not get dead links", async () => {
    auth = { user: { role: "employee", full_name: "Eve" }, hasPermission: () => false };
    show({ role: "employee", unread_notifications: 0, stats: { assigned_openings: 2, assigned_applicants: 5, pending_reviews: 0, approved: 1, shortlisted: 1 } });
    expect(await href(/^Pending reviews$/)).toBeNull();
    expect(await href(/^Applicants$/)).toBeNull();
    expect(await href(/^Assigned openings$/)).toBe("/openings");
  });
});
