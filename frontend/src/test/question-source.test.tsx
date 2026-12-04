import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import AssessmentCard from "@/components/AssessmentCard";
import QuestionBankPage from "@/pages/assessments/QuestionBankPage";
import { api } from "@/services/api";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasPermission: () => true }) }));

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><MemoryRouter>{ui}</MemoryRouter></ToastProvider></QueryClientProvider>);

const page = (items: unknown[]) => ({ data: { items, total: items.length, page: 1, pages: 1, page_size: 15 } });

describe("choosing where assessment questions come from", () => {
  beforeEach(() => vi.restoreAllMocks());

  const pick = (id: number, text: string) => ({ id, text, options: ["a", "b"], topic: "Python", skill: "Python", difficulty: "medium", bank_name: "General", relevant: true });
  const mockApi = (items: ReturnType<typeof pick>[], available = 4) => vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    if (url === "/assessments/bank-availability") return { data: { matching_questions: available, skills: ["Python"] } };
    if (url === "/assessments/bank-questions") return { data: { items, total: items.length, page: 1, pages: 1, page_size: 8 } };
    return page([]);
  });

  it("hybrid: asks for the source, lets you pick questions first, then generates only the remaining places", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 9 } });
    const get = mockApi([pick(11, "What does len([1,2]) return?"), pick(12, "What is a list comprehension?")]);
    wrap(<AssessmentCard applicationId={3} />);
    await userEvent.click(await screen.findByRole("button", { name: "Generate assessment" }));
    expect(await screen.findByText(/Where should the technical/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Generate from the resume and job/)).toBeChecked();
    await userEvent.click(screen.getByLabelText(/Hybrid/));
    expect(await screen.findByText(/4 bank questions currently match this role/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    // Step 2: nothing selected yet, so Next is blocked with a warning.
    expect(await screen.findByText("Select at least 1 question to continue.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await userEvent.click(await screen.findByLabelText(/Select: What does len/));
    await userEvent.click(screen.getByLabelText(/Select: What is a list comprehension/));
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("2 selected");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    // Step 3: picked first, the rest of the total is generated.
    expect(await screen.findByText(/picked from the bank first, then/)).toHaveTextContent("2 picked from the bank first, then 8 generated");
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    const body = post.mock.calls[0][1] as { config: Record<string, unknown> };
    expect(body.config).toMatchObject({ question_source: "hybrid", mcq_count: 10, mcq_bank_count: 2, mcq_question_ids: [11, 12] });
    expect(get).toHaveBeenCalled();
  });

  it("hybrid: the total cannot drop below the picked questions plus one generated", async () => {
    mockApi([pick(11, "Q one"), pick(12, "Q two"), pick(13, "Q three")]);
    wrap(<AssessmentCard applicationId={3} />);
    await userEvent.click(await screen.findByRole("button", { name: "Generate assessment" }));
    await userEvent.click(await screen.findByLabelText(/Hybrid/));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    for (const t of ["Q one", "Q two", "Q three"]) await userEvent.click(await screen.findByLabelText(`Select: ${t}`));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const total = (await screen.findByLabelText("Total technical (MCQ) questions")) as HTMLInputElement;
    await userEvent.clear(total);
    await userEvent.type(total, "3");
    expect(await screen.findByText(/At least 4 questions are required/)).toBeInTheDocument();
  });

  it("bank: sends exactly the hand-picked questions and searches the bank", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 9 } });
    const get = mockApi([pick(21, "Explain decorators"), pick(22, "What is a generator?")]);
    wrap(<AssessmentCard applicationId={3} />);
    await userEvent.click(await screen.findByRole("button", { name: "Generate assessment" }));
    await userEvent.click(await screen.findByLabelText(/Use the question bank/));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.type(await screen.findByLabelText("Search questions"), "gener");
    await waitFor(() => expect(get).toHaveBeenCalledWith("/assessments/bank-questions", expect.objectContaining({ params: expect.objectContaining({ search: "gener", application_id: 3 }) })));
    await userEvent.click(await screen.findByLabelText("Select: What is a generator?"));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(/hand-picked from the bank/)).toBeInTheDocument();
    expect(screen.queryByLabelText("MCQ questions")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect((post.mock.calls[0][1] as { config: Record<string, unknown> }).config).toMatchObject({ question_source: "bank", mcq_count: 1, mcq_question_ids: [22] });
  });

  it("bank: explains an empty bank and will not continue without a selection", async () => {
    mockApi([], 0);
    wrap(<AssessmentCard applicationId={3} />);
    await userEvent.click(await screen.findByRole("button", { name: "Generate assessment" }));
    await userEvent.click(await screen.findByLabelText(/Use the question bank/));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(/The bank has no technical questions for this role yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("resume: no picking step, goes straight to settings", async () => {
    mockApi([]);
    wrap(<AssessmentCard applicationId={3} />);
    await userEvent.click(await screen.findByRole("button", { name: "Generate assessment" }));
    await userEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByLabelText("MCQ questions")).toBeInTheDocument();
    expect(screen.queryByLabelText("Search questions")).not.toBeInTheDocument();
  });
});

describe("question bank sections", () => {
  it("shows general questions and, on the other tab, questions from assessments", async () => {
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url === "/question-banks") return { data: [{ id: 1, name: "General", description: null, category_id: null, category_name: null, is_active: true, question_count: 0, active_question_count: 0 }] };
      if (url === "/question-banks/assessment-questions") return page([{ id: 5, bank_id: 2, topic: "Python", skill: "Python", text: "What does len([1,2]) return?", options: ["1", "2"], correct_index: 1, explanation: null, difficulty: "easy", marks: 1, is_active: true, source: "assessment", verified_by_name: "Ada", updated_at: "2026-12-01T00:00:00Z", assessment_id: 7, assessment_title: "Python assessment", candidate_name: "Jane Doe", opening_title: "Python Developer" }]);
      return page([]);
    });
    wrap(<QuestionBankPage />);
    expect(await screen.findByRole("tab", { name: "General questions" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: "From assessments" }));
    expect(await screen.findByText("What does len([1,2]) return?")).toBeInTheDocument();
    expect(screen.getByText(/Jane Doe · Python Developer/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Python assessment" })).toHaveAttribute("href", "/assessments/7");
  });
});
