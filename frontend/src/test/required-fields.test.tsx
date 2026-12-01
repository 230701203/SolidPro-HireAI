import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import { Field, TextInput } from "@/components/ui";
import InterviewDialog from "@/components/InterviewDialog";
import ScheduleDialog from "@/components/ScheduleDialog";
import ProfileEditPage from "@/pages/applicant/ProfileEditPage";
import OpeningFormPage from "@/pages/recruitment/OpeningFormPage";
import { api } from "@/services/api";

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><MemoryRouter>{ui}</MemoryRouter></ToastProvider></QueryClientProvider>);

beforeEach(() => vi.restoreAllMocks());

describe("required fields", () => {
  it("marks mandatory fields with an asterisk and leaves optional ones plain", () => {
    render(<><Field required label="Name" htmlFor="n"><TextInput id="n" /></Field><Field label="Nickname" htmlFor="m"><TextInput id="m" /></Field></>);
    expect(screen.getByText("Name")).toHaveAttribute("data-required", "true");
    expect(screen.getByText("Nickname")).not.toHaveAttribute("data-required");
  });

  it("applicant profile cannot be saved while mandatory details are empty", async () => {
    const empty = { candidate_id: 1, user_id: 3, full_name: "Dev", email: "d@e.com", mobile: "+91 9876543210", date_of_birth: null, address: null, city: null, state: null, country: null,
      linkedin_url: null, portfolio_url: null, github_url: null, highest_qualification: null, total_experience_years: null, education: [], experience: [], skills: [], resumes: [], completion: 0, missing: [] };
    vi.spyOn(api, "get").mockResolvedValue({ data: empty });
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    wrap(<ProfileEditPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Enter your date of birth")).toBeInTheDocument();
    expect(screen.getByText("Enter your address")).toBeInTheDocument();
    expect(screen.getByText("Enter your city")).toBeInTheDocument();
    expect(screen.getByText("Enter your total experience (0 if you are a fresher)")).toBeInTheDocument();
    expect(screen.getByText("Add at least one technical skill")).toBeInTheDocument();
    expect(screen.getAllByText(/at least one education entry/i).length).toBeGreaterThan(0);
    expect(put).not.toHaveBeenCalled();
  });

  it("new job opening needs a location as well as title, category and description", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [] });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 1 } });
    wrap(<OpeningFormPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Save|Create/ }));
    expect(await screen.findByText("Enter the job location (or Remote)")).toBeInTheDocument();
    expect(screen.getByText(/Enter a job title/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("an online interview needs a meeting link before it can be saved", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    wrap(<InterviewDialog applicationId={4} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByText(/Enter the meeting link/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Meeting link/), "https://meet.example.com/abc");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
  });

  it("a test window must close after it opens", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    wrap(<ScheduleDialog applicationId={4} durationMinutes={45} onClose={() => {}} />);
    await userEvent.clear(screen.getByLabelText(/Window closes/));
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByText("Choose when the window closes")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});
