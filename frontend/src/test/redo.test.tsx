import type { ReactElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import ScheduleDetailPage from "@/pages/scheduling/ScheduleDetailPage";
import { api } from "@/services/api";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role: "admin" }, hasPermission: () => true, loading: false }) }));

function wrap(el: ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/schedules/9"]}><ToastProvider><Routes><Route path="/schedules/:id" element={el} /></Routes></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}
const sched = (over: Record<string, unknown> = {}) => ({
  id: 9, application_id: 1, candidate_name: "Asha", opening_title: "Dev", assessment_title: "Dev test", status: "completed", window_start: "2026-11-20T09:00:00Z", window_end: "2026-11-21T09:00:00Z",
  duration_minutes: 45, pending_reschedule: false, attempt_status: "submitted", monitoring_flagged: false, is_redo: false, assessment_id: 1, version: 1, is_mock: false, instructions: null,
  link_expires_at: "2026-11-21T09:00:00Z", accepted_at: null, cancelled_at: null, cancel_reason: null, candidate_email: "a@x.com", reschedules: [], events: [], attempt: null,
  can_edit: false, can_manage: true, evaluation_id: null, invite_link: null, monitoring: null, redo_of_id: null, redo_reason: null, redone_as_id: null, can_redo: true, ...over,
});

beforeEach(() => vi.restoreAllMocks());

describe("Redo test", () => {
  it("needs a reason, then sends a redo and shows the new invitation link", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: sched() });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: sched({ id: 10, status: "invited", redo_of_id: 9, invite_link: "https://app/invite/abc" }) });
    wrap(<ScheduleDetailPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Redo test" }));
    expect(screen.getByText(/earlier attempt and its result are kept/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByText(/at least 5 characters/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Reason for the redo/), "The test crashed halfway");
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/schedules/9/redo", expect.objectContaining({ reason: "The test crashed halfway", window_start: expect.any(String), window_end: expect.any(String) })));
    expect(await screen.findByLabelText("Invitation link")).toHaveValue("https://app/invite/abc");
  });

  it("offers no redo once it has been redone, and links the two attempts both ways", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: sched({ can_redo: false, redone_as_id: 10 }) });
    const first = wrap(<ScheduleDetailPage />);
    expect(await screen.findByText(/This test was redone/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "open the new attempt" })).toHaveAttribute("href", "/schedules/10");
    expect(screen.queryByRole("button", { name: "Redo test" })).not.toBeInTheDocument();
    first.unmount();
    vi.spyOn(api, "get").mockResolvedValue({ data: sched({ id: 10, status: "invited", can_redo: false, redo_of_id: 9, redo_reason: "Candidate had no power" }) });
    wrap(<ScheduleDetailPage />);
    expect(await screen.findByText(/Candidate had no power/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "the earlier test" })).toHaveAttribute("href", "/schedules/9");
  });
});

describe("Open evaluation", () => {
  it("opens the Test Evaluation workspace, not the results page", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: sched({ evaluation_id: 33, attempt: { status: "submitted", submitted_at: "2026-11-20T10:00:00Z", submit_reason: "manual", started_at: "2026-11-20T09:00:00Z", deadline_at: "2026-11-20T09:45:00Z", answered: 5, total_questions: 5, recordings: 0 } }) });
    wrap(<ScheduleDetailPage />);
    expect((await screen.findByRole("link", { name: "Open evaluation" })).getAttribute("href")).toBe("/evaluation/33");
  });
});
