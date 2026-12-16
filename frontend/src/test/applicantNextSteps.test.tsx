import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApplicantNextSteps, { buildApplicantSteps } from "@/components/ApplicantNextSteps";
import { api } from "@/services/api";
import type { ApplicationDetail, Invitation } from "@/types";

const inv = (o: Partial<Invitation> = {}) => ({ id: 4, application_id: 7, status: "invited", window_start: "2026-12-20T09:00:00Z", window_end: "2026-12-20T18:00:00Z", duration_minutes: 45, can_start: false, attempt_id: null, ...o }) as Invitation;
const next = (status: string, i?: Invitation | null) => buildApplicantSteps(status, i).find((s) => !s.done)?.id;

describe("buildApplicantSteps", () => {
  it("waits for review, then asks for a reply when information is requested", () => {
    expect(next("under_review", null)).toBe("review");
    expect(next("info_requested", null)).toBe("info");
  });
  it("waits for an invitation after approval, then accept, take, and wait for the result", () => {
    expect(next("approved", null)).toBe("invite");
    expect(next("approved", inv())).toBe("accept");
    expect(next("approved", inv({ status: "accepted" }))).toBe("take");
    expect(next("approved", inv({ status: "completed" }))).toBe("result");
  });
  it("tells the applicant when the window was missed, and ends when rejected", () => {
    expect(next("approved", inv({ status: "expired" }))).toBe("invite-problem");
    expect(buildApplicantSteps("rejected", null)).toEqual([]);
  });
  it("is finished once selected", () => { expect(next("selected", inv({ status: "completed" }))).toBeUndefined(); });
});

const app = { id: 7, status: "approved" } as unknown as ApplicationDetail;
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());
describe("Applicant next steps card", () => {
  it("links to the invitation, and can be hidden", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [inv({ status: "accepted", can_start: true })] } as never);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ApplicantNextSteps application={app} /></MemoryRouter></QueryClientProvider>);
    expect((await screen.findByRole("link", { name: /Start the test/ })).getAttribute("href")).toBe("/my-tests/4");
    await userEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(screen.getByRole("button", { name: /Show what happens next/ })).toBeInTheDocument();
  });
});
