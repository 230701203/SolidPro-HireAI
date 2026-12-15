import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import ApplicantDetailsDialog from "@/components/ApplicantDetailsDialog";
import DownloadApplicantPdf from "@/components/DownloadApplicantPdf";
import { api } from "@/services/api";

let role = "admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role } }) }));
vi.mock("@/components/ProfileView", () => ({ default: ({ p }: { p: { email: string } }) => <div>profile of {p.email}</div> }));

const wrap = (el: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ToastProvider>{el}</ToastProvider></MemoryRouter></QueryClientProvider>,
);
afterEach(() => { vi.restoreAllMocks(); role = "admin"; });

describe("Applicant details and PDF", () => {
  it("opens the applicant's profile by account id and downloads the PDF", async () => {
    const get = vi.spyOn(api, "get").mockImplementation(async (url: string) => (url.endsWith("/pdf") ? { data: new Blob(["%PDF-"]) } : url.endsWith("/watchers") ? { data: { watchers: [], staff: [] } } : { data: { candidate_id: 7, full_name: "Asha Rao", email: "a@x.com" } }) as never);
    URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn();
    wrap(<ApplicantDetailsDialog userId={42} name="Asha Rao" onClose={() => {}} />);
    expect(await screen.findByText("profile of a@x.com")).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/applicants/by-user/42");
    await userEvent.click(screen.getByRole("button", { name: /Download applicant data as PDF/ }));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/applicants/7/pdf", { responseType: "blob" }));
  });
  it("shows the button to admins only", () => {
    role = "employee";
    wrap(<DownloadApplicantPdf candidateId={7} name="Asha" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
