import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import ApplicantDetailPage from "@/pages/recruitment/ApplicantDetailPage";
import { api } from "@/services/api";

let role = "admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role } }) }));
vi.mock("@/components/ProfileView", () => ({ default: () => <div>profile</div> }));

const view = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={["/applicants/7"]}><ToastProvider>
    <Routes><Route path="/applicants/:id" element={<ApplicantDetailPage />} /></Routes></ToastProvider></MemoryRouter></QueryClientProvider>,
);

afterEach(() => { vi.restoreAllMocks(); role = "admin"; });

describe("Applicant PDF download", () => {
  it("lets an admin download the applicant PDF", async () => {
    const get = vi.spyOn(api, "get").mockImplementation(async (url: string) => (url.endsWith("/pdf") ? { data: new Blob(["%PDF-"]) } : { data: { full_name: "Asha Rao" } }) as never);
    URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn();
    view();
    await userEvent.click(await screen.findByRole("button", { name: /Download PDF/ }));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/applicants/7/pdf", { responseType: "blob" }));
  });
  it("hides the button from other staff", async () => {
    role = "employee";
    vi.spyOn(api, "get").mockResolvedValue({ data: { full_name: "Asha Rao" } });
    view();
    await screen.findByText("profile");
    expect(screen.queryByRole("button", { name: /Download PDF/ })).toBeNull();
  });
});
