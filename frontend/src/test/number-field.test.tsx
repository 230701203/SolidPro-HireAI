import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import AssessmentCard from "@/components/AssessmentCard";
import { api } from "@/services/api";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ hasPermission: () => true }) }));

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><MemoryRouter>{ui}</MemoryRouter></ToastProvider></QueryClientProvider>);

async function openSettings() {
  vi.spyOn(api, "get").mockImplementation(async (url: string) => (url === "/assessments/bank-availability" ? { data: { matching_questions: 50, skills: [] } } : { data: { items: [], total: 0, page: 1, pages: 1, page_size: 1 } }));
  wrap(<AssessmentCard applicationId={3} />);
  await userEvent.click(await screen.findByRole("button", { name: "Generate assessment" }));
  await userEvent.click(await screen.findByRole("button", { name: "Next" }));
}

describe("assessment number boxes", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("can be cleared completely and retyped, warning about the minimum while empty or too low", async () => {
    await openSettings();
    const mcq = screen.getByLabelText("MCQ questions") as HTMLInputElement;
    await userEvent.clear(mcq);
    expect(mcq.value).toBe(""); // used to jump back to a base number
    expect(await screen.findByText(/minimum is 1 question/)).toBeInTheDocument();
    await userEvent.type(mcq, "0");
    expect(await screen.findByText(/At least 1 question is required/)).toBeInTheDocument();
    await userEvent.clear(mcq);
    await userEvent.type(mcq, "12");
    expect(mcq.value).toBe("12");
    expect(screen.queryByText(/At least 1 question/)).not.toBeInTheDocument();
  });

  it("puts a valid number back when you leave the box empty or too high, and sends only valid numbers", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 9 } });
    await openSettings();
    const apt = screen.getByLabelText("Aptitude questions") as HTMLInputElement;
    await userEvent.clear(apt);
    await userEvent.tab();
    expect(apt.value).toBe("1"); // minimum
    const mcq = screen.getByLabelText("MCQ questions") as HTMLInputElement;
    await userEvent.clear(mcq);
    await userEvent.type(mcq, "99");
    expect(await screen.findByText(/At most 40 questions allowed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect((post.mock.calls[0][1] as { config: Record<string, number> }).config).toMatchObject({ mcq_count: 40, aptitude_count: 1 });
  });
});
