import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockTestPage from "@/pages/tests/MockTestPage";
import { api } from "@/services/api";

const test = {
  questions: [
    { id: "m1", section: "mcq", text: "Pick the first", options: ["A", "B"] },
    { id: "a7", section: "aptitude", text: "Pick the second", options: ["C", "D"] },
  ],
  sentences: ["The quick brown fox."],
  record_seconds: 20,
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><MockTestPage /></MemoryRouter></QueryClientProvider>);
}

describe("MockTestPage", () => {
  beforeEach(() => { vi.spyOn(api, "get").mockResolvedValue({ data: test } as never); });
  afterEach(() => vi.restoreAllMocks());

  it("walks through the questions and the sentence, then shows only a score", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { score: 1, total: 2, sections: { mcq: { score: 1, total: 1 }, aptitude: { score: 0, total: 1 } } } } as never);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /start mock test/i }));
    await user.click(screen.getByLabelText("A"));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByLabelText("D"));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("button", { name: /play sentence/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /finish/i }));
    await waitFor(() => expect(screen.getByTestId("mock-score")).toHaveTextContent("1 / 2"));
    expect(post).toHaveBeenCalledWith("/mock-test/score", { answers: { m1: 0, a7: 1 } });
    expect(screen.getByText(/practice only/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /take another mock test/i })).toBeInTheDocument();
  });

  it("lets an unanswered question go through as blank", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { score: 0, total: 2, sections: {} } } as never);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /start mock test/i }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: /finish/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/mock-test/score", { answers: {} }));
  });
});
