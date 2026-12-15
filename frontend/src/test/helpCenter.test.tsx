import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import AssessmentFeedback from "@/components/AssessmentFeedback";
import HelpCenterPage from "@/pages/HelpCenterPage";
import { api } from "@/services/api";

let role = "applicant";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role, full_name: "Me" } }) }));

const wrap = (el: React.ReactElement, path = "/help") => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[path]}><ToastProvider>{el}</ToastProvider></MemoryRouter></QueryClientProvider>,
);
const ticket = (o = {}) => ({ id: 1, kind: "problem", subject: "Camera is black", body: "It stays black.", page: null, rating: null, status: "open", admin_reply: null, replied_at: null, created_at: "2026-12-10T10:00:00Z", ...o });

afterEach(() => { vi.restoreAllMocks(); role = "applicant"; });

describe("Help Center", () => {
  it("shows role-specific answers and hides the inbox from non-admins", async () => {
    wrap(<HelpCenterPage />);
    expect(screen.getByText("My camera or microphone does not work in the test")).toBeInTheDocument();
    expect(screen.queryByText("I cannot hear a recording an applicant made")).toBeNull();
    expect(screen.queryByRole("tab", { name: "Inbox" })).toBeNull();
    await userEvent.click(screen.getByText("Can I change the time of my test?"));
    expect(screen.getByText(/Request a different time/)).toBeInTheDocument();
  });

  it("sends a problem report and moves to My requests", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: ticket() });
    vi.spyOn(api, "get").mockResolvedValue({ data: [ticket({ admin_reply: "Allow the camera in the address bar." })] });
    wrap(<HelpCenterPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Contact us" }));
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Subject/), "Camera is black");
    await userEvent.type(screen.getByLabelText(/Details/), "It stays black on the test page.");
    await userEvent.click(send);
    expect(post).toHaveBeenCalledWith("/help/tickets", expect.objectContaining({ kind: "problem", subject: "Camera is black" }));
    expect(await screen.findByText("Allow the camera in the address bar.")).toBeInTheDocument(); // shows the reply under My requests
  });

  it("gives admins an inbox with the assessment rating average and lets them reply", async () => {
    role = "admin";
    const patch = vi.spyOn(api, "patch").mockResolvedValue({ data: ticket() });
    vi.spyOn(api, "get").mockResolvedValue({ data: { items: [{ ...ticket(), user_name: "Asha Rao", user_email: "a@x.com", user_role: "applicant", schedule_id: null }], total: 1, page: 1, pages: 1, page_size: 10, assessment_rating_average: 4.5, assessment_rating_count: 2 } });
    wrap(<HelpCenterPage />, "/help?tab=inbox");
    expect(await screen.findByText("Camera is black")).toBeInTheDocument();
    expect(screen.getByText("4.5")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reply" }));
    await userEvent.type(screen.getByLabelText("Reply"), "Fixed in the next update.");
    await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(patch).toHaveBeenCalledWith("/help/tickets/1", { status: undefined, reply: "Fixed in the next update." });
  });
});

describe("Assessment mini feedback", () => {
  it("sends a star rating with an optional comment, then thanks the applicant", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    wrap(<AssessmentFeedback attemptId={11} />);
    const send = screen.getByRole("button", { name: "Send feedback" });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: /4 stars/ }));
    await userEvent.type(screen.getByLabelText("Comment (optional)"), "Clear instructions");
    await userEvent.click(send);
    expect(post).toHaveBeenCalledWith("/attempts/11/feedback", { rating: 4, comment: "Clear instructions" });
    expect(await screen.findByRole("status")).toHaveTextContent(/Thank you/);
  });

  it("can be skipped, and treats an already-given rating as done", async () => {
    wrap(<AssessmentFeedback attemptId={11} />);
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByText("How was this assessment?")).toBeNull();
    vi.spyOn(api, "post").mockRejectedValue({ response: { data: { error: { code: "already_given", message: "x" } } } });
    wrap(<AssessmentFeedback attemptId={12} />);
    await userEvent.click(screen.getAllByRole("radio", { name: /5 stars/ })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await within(document.body).findByText(/Thank you/)).toBeInTheDocument();
  });
});
