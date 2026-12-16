import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NextSteps, { buildSteps, type StepContext } from "@/components/NextSteps";
import { api } from "@/services/api";
import type { ApplicationDetail } from "@/types";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" }, hasPermission: () => true }) }));

const ctx = (o: Partial<StepContext> = {}): StepContext => ({
  status: "submitted", canReview: true, isAdmin: true,
  perms: { generate: true, approveAssessment: true, schedule: true, review: true }, watchers: 0, assessment: undefined, schedule: undefined, ...o,
});
const ids = (c: StepContext) => buildSteps(c).filter((s) => !s.done).map((s) => s.id);

describe("buildSteps", () => {
  it("starts with the monitoring team, then the review", () => {
    expect(ids(ctx())[0]).toBe("team");
    expect(ids(ctx({ watchers: 2 }))[0]).toBe("start");
  });
  it("leaves out steps the person cannot do", () => {
    const s = buildSteps(ctx({ isAdmin: false, status: "approved", perms: { generate: false, approveAssessment: false, schedule: false, review: false } }));
    expect(s.map((x) => x.id)).toEqual(["start", "read", "decide"]);
  });
  it("walks from approval to scheduling to results", () => {
    expect(ids(ctx({ status: "approved", watchers: 1 }))).toContain("assessment");
    expect(ids(ctx({ status: "approved", watchers: 1, assessment: { id: 5, status: "draft" }, schedule: null }))[0]).toBe("approve-assessment");
    expect(ids(ctx({ status: "approved", watchers: 1, assessment: { id: 5, status: "approved" }, schedule: null }))[0]).toBe("schedule");
    const r = buildSteps(ctx({ status: "approved", watchers: 1, assessment: { id: 5, status: "approved" }, schedule: { id: 9, status: "completed" } })).find((s) => s.id === "results");
    expect(r?.action?.to).toBe("/schedules/9");
  });
  it("has nothing to do once rejected", () => { expect(buildSteps(ctx({ status: "rejected" }))).toEqual([]); });
});

const app = { id: 7, candidate_id: 3, status: "submitted", can_review: true } as unknown as ApplicationDetail;
const show = (a = app, onStart = vi.fn(), onDecide = vi.fn()) => {
  vi.spyOn(api, "get").mockImplementation(async (u: string) => ({ data: u.includes("watchers") ? { watchers: [] } : { items: [] } }) as never);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><NextSteps application={a} onStart={onStart} onDecide={onDecide} /></MemoryRouter></QueryClientProvider>);
  return { onStart, onDecide };
};
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Next steps card", () => {
  it("shows the next step and moves on when it is skipped, and can be restored", async () => {
    const { onStart } = show();
    expect((await screen.findAllByText("Choose who monitors this applicant")).length).toBe(2);
    await userEvent.click(screen.getByRole("button", { name: "Skip this step" }));
    await waitFor(() => expect(screen.getAllByText("Start the review").length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("button", { name: "Start review" }));
    expect(onStart).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Restore/ }));
    expect(screen.queryByText("skipped")).not.toBeInTheDocument();
  });
  it("can be hidden and shown again", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Hide" }));
    await userEvent.click(screen.getByRole("button", { name: /Show next steps/ }));
    expect(screen.getByText("What to do next")).toBeInTheDocument();
  });
});
