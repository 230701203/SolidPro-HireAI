import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ShareDialog from "@/components/ShareDialog";
import ReferralLandingPage from "@/pages/referrals/ReferralLandingPage";
import ReferralsPage from "@/pages/referrals/ReferralsPage";
import { NAV } from "@/layouts/navigation";
import { api } from "@/services/api";
import { ToastProvider } from "@/components/Toast";
import { clearReferral, readReferral } from "@/utils/referral";

let currentUser: { id: number; role: string; full_name: string; permissions: string[] } | null = null;
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: currentUser, hasPermission: () => true, loading: false }),
}));

const qc = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrap = (ui: React.ReactNode, path = "/") => render(
  <QueryClientProvider client={qc()}><ToastProvider><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></ToastProvider></QueryClientProvider>);

beforeEach(() => { vi.restoreAllMocks(); clearReferral(); currentUser = null; });

describe("share dialog", () => {
  it("warns about the 3-day expiry and creates a copyable link without an email", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 1, link: "http://x/refer/abc123", expires_at: "2026-12-05T10:00:00Z", emailed: false } });
    wrap(<ShareDialog openingId={7} openingTitle="CAD Engineer" onClose={() => undefined} />);
    expect(screen.getByText(/3 days/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Create link/ }));
    expect(post).toHaveBeenCalledWith("/referrals", { opening_id: 7, email: null, name: null, note: null });
    expect(await screen.findByDisplayValue("http://x/refer/abc123")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("validates the email and sends it with the invite", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 2, link: "http://x/refer/def", expires_at: "2026-12-05T10:00:00Z", emailed: true } });
    wrap(<ShareDialog openingId={null} onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("Their email"), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: /Send invite/ }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Their email"));
    await userEvent.type(screen.getByLabelText("Their email"), "friend@gmail.com");
    await userEvent.type(screen.getByLabelText("Their name"), "Fran");
    await userEvent.click(screen.getByRole("button", { name: /Send invite/ }));
    expect(post).toHaveBeenCalledWith("/referrals", { opening_id: null, email: "friend@gmail.com", name: "Fran", note: null });
    expect(await screen.findByText(/Invite emailed to friend@gmail.com/)).toBeInTheDocument();
  });
});

describe("invite landing page", () => {
  const view = (over: object) => ({ state: "valid", referrer_name: "Priya", invitee_name: null, note: "Great team", expires_at: "2026-12-05T10:00:00Z", opening_closed: false,
    opening: { id: 9, title: "CAD Engineer", category_name: "CAD", description: "Design things", location: "Chennai", employment_type: "full_time", work_mode: "onsite", deadline: null }, ...over });
  const open = () => wrap(<Routes><Route path="/refer/:token" element={<ReferralLandingPage />} /></Routes>, "/refer/tok123");

  it("shows the job to a signed-out visitor and remembers the link", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: view({}) });
    open();
    expect(await screen.findByText("CAD Engineer")).toBeInTheDocument();
    expect(screen.getByText(/Priya thinks/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create an account" })).toBeInTheDocument();
    await waitFor(() => expect(readReferral()).toEqual({ token: "tok123", openingId: 9 }));
  });

  it.each([["expired", /expired/], ["claimed", /already been used/], ["revoked", /cancelled/], ["invalid", /not valid/]])("explains a %s link", async (state, text) => {
    vi.spyOn(api, "get").mockResolvedValue({ data: view({ state, opening: null }) });
    open();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(readReferral()).toBeNull();
  });

  it("lets a signed-in candidate claim the link", async () => {
    currentUser = { id: 1, role: "applicant", full_name: "Jane", permissions: [] };
    vi.spyOn(api, "get").mockResolvedValue({ data: view({}) });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { opening_id: 9 } });
    wrap(<Routes><Route path="/refer/:token" element={<ReferralLandingPage />} /><Route path="/jobs/:id" element={<span>job page</span>} /></Routes>, "/refer/tok123");
    await userEvent.click(await screen.findByRole("button", { name: /View position/ }));
    expect(post).toHaveBeenCalledWith("/referrals/claim", { token: "tok123" });
    expect(await screen.findByText("job page")).toBeInTheDocument();
  });
});

describe("referrals sub-module", () => {
  it("is listed under Hiring for admins and employees, not applicants", () => {
    for (const r of ["admin", "employee"] as const) expect(NAV[r].find((i) => i.to === "/referrals")?.group).toBe("Hiring");
    expect(NAV.applicant.some((i) => i.to === "/referrals")).toBe(false);
  });

  it("lists every open position to share and the user's referrals, and opens the share dialog", async () => {
    currentUser = { id: 1, role: "employee", full_name: "Emp", permissions: [] };
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url.includes("shareable")) return { data: [{ id: 5, title: "Intern - Design", category_name: "Intern", location: null, employment_type: "internship", work_mode: "remote", deadline: null }] };
      return { data: { items: [{ id: 1, channel: "email", opening_id: 5, opening_title: "Intern - Design", referrer_name: "Emp", invitee_name: "Sam", invitee_email: "sam@gmail.com", referee_name: null, status: "pending", application_id: null, application_status: null, note: null, expires_at: "2026-12-05T10:00:00Z", created_at: "2026-12-02T10:00:00Z" }], total: 1, page: 1, page_size: 15, pages: 1 } };
    });
    wrap(<ReferralsPage />);
    const share = await screen.findByRole("button", { name: "Share Intern - Design" });
    expect(await screen.findByText("sam@gmail.com")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Invited")).toBeInTheDocument();
    await userEvent.click(share);
    expect(within(screen.getByRole("dialog")).getByText(/3 days/)).toBeInTheDocument();
  });
});
