import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import EvaluationQueuePage from "@/pages/evaluation/EvaluationQueuePage";
import EvaluationWorkspacePage from "@/pages/evaluation/EvaluationWorkspacePage";
import { api } from "@/services/api";

let role = "admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role }, hasPermission: () => true }) }));
vi.mock("@/components/RecordingPlayer", () => ({ default: () => <div>player</div> }));
vi.mock("@/components/MonitoringCard", () => ({ default: () => null }));
vi.mock("@/components/SnapshotGallery", () => ({ default: () => null }));

const row = (o = {}) => ({ id: 5, application_id: 3, schedule_id: 9, candidate_name: "Jane Doe", opening_title: "Python Developer", test_date: new Date().toISOString(), status: "draft", total_marks: 3, total_obtained: 1, percentage: 33, unresolved: 1, released: false, application_status: "approved", reviewer_id: null, reviewer_name: null, assigned_at: null, ...o });
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pages: 1, page_size: 15 });
const item = (id: number, position: number, final: number | null) => ({ id, question_id: id, section: "mcq", position, text: `Question ${position}?`, options: ["a", "b"], selected_index: 0, selected_text: "a", correct_index: 1, correct_text: "b", is_correct: false, unanswered: false, max_marks: 1, auto_marks: 0, final_marks: final, overridden: false, needs_review: final == null, review_note: null, stt_status: "not_applicable", speech: null, recordings: [] });
const detail = (o = {}) => ({ ...row(), candidate_email: "j@x.com", assessment_title: "Python test", assessment_is_mock: false, duration_minutes: 30, time_taken_seconds: 600, summary: null, sections: [], overrides: [], comments: [], blockers: ["1 item(s) still need a score."], can_edit: true, speech_provider: null, speech_is_mock: false, applicant_feedback: null, finalized_at: null, released_at: null, monitoring: null, candidate_feedback: null,
  groups: [{ kind: "mcq", title: "MCQ", items: [item(1, 1, 0), item(2, 2, null), item(3, 3, null)] }], ...o });

const wrap = (el: React.ReactElement, path: string, route: string, workspace?: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[path]}><ToastProvider><Routes><Route path={route} element={el} />{workspace && <Route path="/evaluation/:id" element={workspace} />}</Routes></ToastProvider></MemoryRouter></QueryClientProvider>,
);
afterEach(() => { vi.restoreAllMocks(); role = "admin"; });

describe("Test Evaluation queue", () => {
  it("shows tab counts and lets a reviewer take an unassigned result", async () => {
    const get = vi.spyOn(api, "get").mockImplementation(async (url: string) => (url.endsWith("/queue-summary") ? { data: { unassigned: 4, mine: 1, in_review: 5, approved: 2 } } : { data: page([row()]) }) as never);
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);
    wrap(<EvaluationQueuePage />, "/evaluation", "/evaluation", <div>Opened workspace</div>);
    expect(await screen.findByRole("tab", { name: /Unassigned\s*4/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /My queue\s*1/ })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Take and review" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/evaluations/5/assign", { user_id: 1 }));
    expect(get).toHaveBeenCalledWith("/evaluations", { params: expect.objectContaining({ status: "draft", reviewer: "none" }) });
    expect(await screen.findByText("Opened workspace")).toBeInTheDocument(); // taking a result goes straight into reviewing it
  });

  it("opens on My queue for employees and queries only their results", async () => {
    role = "employee";
    const get = vi.spyOn(api, "get").mockImplementation(async (url: string) => (url.endsWith("/queue-summary") ? { data: { unassigned: 0, mine: 1, in_review: 1, approved: 0 } } : { data: page([row({ reviewer_id: 1, reviewer_name: "Me" })]) }) as never);
    wrap(<EvaluationQueuePage />, "/evaluation", "/evaluation");
    expect(await screen.findByRole("link", { name: "Continue review" })).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/evaluations", { params: expect.objectContaining({ reviewer: "me" }) });
  });
});

describe("Test Evaluation workspace", () => {
  it("steps through the items that still need a score and blocks approval until done", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url: string) => (url.endsWith("/reviewers") ? { data: [{ user_id: 1, full_name: "Ada Admin", role: "admin" }] } : { data: detail() }) as never);
    wrap(<EvaluationWorkspacePage />, "/evaluation/5", "/evaluation/:id");
    expect(await screen.findByText("2 of 3 still need a score")).toBeInTheDocument();
    expect(screen.getByText(/item 1 of 2/)).toBeInTheDocument();
    expect(screen.getByText(/2\. Question 2\?/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByText(/3\. Question 3\?/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve evaluation" })).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /Only items to score/ }));
    expect(screen.getByText(/of 3$/)).toBeInTheDocument();
  });

  it("lets an admin assign a reviewer and approve when everything is scored", async () => {
    const d = detail({ blockers: [], groups: [{ kind: "mcq", title: "MCQ", items: [item(1, 1, 0)] }] });
    vi.spyOn(api, "get").mockImplementation(async (url: string) => (url.endsWith("/reviewers") ? { data: [{ user_id: 7, full_name: "Eve Employee", role: "employee" }] } : { data: d }) as never);
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);
    wrap(<EvaluationWorkspacePage />, "/evaluation/5", "/evaluation/:id");
    await userEvent.selectOptions(await screen.findByLabelText("Assign reviewer"), "7");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/evaluations/5/assign", { user_id: 7 }));
    await userEvent.click(screen.getByRole("button", { name: "Approve evaluation" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/evaluations/5/finalize", {}));
  });
});
