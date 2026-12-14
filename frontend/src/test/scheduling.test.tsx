import type { ReactElement } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import MyTestDetailPage from "@/pages/tests/MyTestDetailPage";
import TestRunnerPage from "@/pages/tests/TestRunnerPage";
import { api } from "@/services/api";
import { stopCamera } from "@/proctoring/camera";
import { setFaceMonitorFactory, type FaceHandlers } from "@/proctoring/faceMonitor";
import type { Invitation, TakeAttempt } from "@/types";

const inv = (over: Partial<Invitation> = {}): Invitation => ({
  id: 5, application_id: 3, opening_title: "Python Developer", assessment_title: "Python Developer assessment", status: "accepted",
  window_start: "2026-11-20T09:00:00Z", window_end: "2026-11-21T09:00:00Z", duration_minutes: 45, instructions: null, link_expires_at: "2026-11-21T09:00:00Z",
  sections: [{ kind: "mcq", title: "MCQ", questions: 3 }, { kind: "repeat_sentence", title: "Repeat the Sentence", questions: 2 }], has_repeat_sentence: true,
  rs_max_replays: 1, rs_max_attempts: 1, rs_record_seconds: 20, can_accept: false, can_start: true, start_blocked_reason: null, can_request_reschedule: true,
  attempt_id: null, reschedules: [], server_now: "2026-11-20T10:00:00Z", ...over,
});

function wrap(path: string, route: string, el: ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><ToastProvider><Routes><Route path={route} element={el} /></Routes></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}
/** A fake webcam: getUserMedia resolves with a stream whose video track can be "unplugged" with fake.unplug(). */
const fake = { ended: [] as (() => void)[], unplug() { this.ended.forEach((f) => f()); }, allow: true };
function installCamera() {
  fake.ended = []; fake.allow = true;
  const track = { stop: vi.fn(), addEventListener: (_: string, f: () => void) => { fake.ended.push(f); } };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn(async () => { if (!fake.allow) throw new Error("denied"); return stream; }) } });
}
beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); stopCamera(); installCamera(); });

describe("My test page", () => {
  it("explains recording and the no-penalty policy, and needs agreement and a camera before Start", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: inv() });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { id: 11, session_id: "s" } });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    expect(await screen.findByText(/speaking section/i)).toBeInTheDocument();
    expect(screen.getByText(/never fail or reject you automatically/i)).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start test" });
    expect(start).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox"));
    expect(start).toBeDisabled(); // agreed, but the camera is still off
    await userEvent.click(screen.getByRole("button", { name: /Turn on camera/ }));
    expect(await screen.findByText(/Your camera is on/)).toBeInTheDocument();
    expect(start).toBeEnabled();
    await userEvent.click(start);
    expect(post).toHaveBeenCalledWith("/test-invitations/5/start", { consent: true, camera_ready: true });
  });
  it("does not let the applicant start while no face is detected, and unlocks once a face is in view", async () => {
    let h!: FaceHandlers;
    setFaceMonitorFactory(() => ({ start: (_v, handlers) => { h = handlers; }, stop() {} }));
    vi.spyOn(api, "get").mockResolvedValue({ data: inv() });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    await userEvent.click(await screen.findByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: /Turn on camera/ }));
    await waitFor(() => expect(h).toBeDefined());
    act(() => h.onState({ status: "no_face", boxes: [] }));
    expect(await screen.findByText(/We can't see your face/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start test" })).toBeDisabled();
    act(() => h.onState({ status: "camera_covered", boxes: [] }));
    expect(await screen.findByText(/covered or blocked/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start test" })).toBeDisabled();
    act(() => h.onState({ status: "ok", boxes: [{ x: 0.3, y: 0.2, w: 0.3, h: 0.4 }] }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Start test" })).toBeEnabled());
    setFaceMonitorFactory(null);
  });
  it("shows the instructions and keeps Start locked until they are agreed, even with the camera on", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: inv() });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    expect(await screen.findByRole("region", { name: "Important instructions" })).toHaveTextContent(/5 questions and lasts 45 minutes/);
    expect(screen.getByText(/Tab switching is monitored/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Turn on camera/ }));
    await screen.findByText(/Your camera is on/);
    expect(screen.getByRole("button", { name: "Start test" })).toBeDisabled();
    expect(screen.getByText(/Agree to the instructions to continue/)).toBeInTheDocument();
  });
  it("says what to do when the camera is blocked and does not allow starting", async () => {
    fake.allow = false;
    vi.spyOn(api, "get").mockResolvedValue({ data: inv() });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    await userEvent.click(await screen.findByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: /Turn on camera/ }));
    expect(await screen.findByText(/Camera access was blocked/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start test" })).toBeDisabled();
  });
  it("shows why the test cannot start yet and no start button", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: inv({ can_start: false, start_blocked_reason: "The test opens on 20 Nov 2026." }) });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    expect(await screen.findByText(/test opens on/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start test" })).not.toBeInTheDocument();
  });
  it("lets the applicant accept an invitation", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({ data: inv({ status: "invited", can_accept: true, can_start: false, start_blocked_reason: "Accept the invitation first." }) });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: inv() });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
    expect(post).toHaveBeenCalledWith("/test-invitations/5/accept");
    expect(get).toHaveBeenCalled();
  });
  it("offers to accept or decline a suggested alternative time", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: inv({ reschedules: [{ id: 9, reason: "exam", preferred_start: null, status: "alternative_suggested", comment: "How about this?", new_window_start: "2026-11-25T09:00:00Z", new_window_end: "2026-11-25T17:00:00Z", created_at: "2026-11-19T09:00:00Z", decided_at: null }] }) });
    wrap("/my-tests/5", "/my-tests/:id", <MyTestDetailPage />);
    expect(await screen.findByText(/different time was suggested/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept new time" })).toBeInTheDocument();
  });
});

const attempt = (): TakeAttempt => ({
  id: 11, status: "in_progress", assessment_title: "Python Developer assessment", started_at: new Date().toISOString(),
  deadline_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(), server_now: new Date().toISOString(), submitted_at: null, session_id: null, rs_record_seconds: 20, tab_switches: 0,
  sections: [
    { kind: "mcq", title: "MCQ", questions: [{ id: 1, section: "mcq", position: 1, text: "Which keyword defines a function?", options: [{ id: 2, text: "def" }, { id: 0, text: "func" }], marks: 1, selected: null, marked: false, plays_used: 0, plays_allowed: null, recordings_used: 0, recordings_allowed: null }] },
    { kind: "repeat_sentence", title: "Repeat the Sentence", questions: [{ id: 2, section: "repeat_sentence", position: 1, text: null, options: null, marks: 2, selected: null, marked: false, plays_used: 0, plays_allowed: 2, recordings_used: 0, recordings_allowed: 1 }] },
  ],
});

describe("Test runner", () => {
  const open = () => { sessionStorage.setItem("hireai-attempt-session-11", "sess-1"); return wrap("/take/11", "/take/:attemptId", <TestRunnerPage />); };

  it("shows the timer, questions and a no-penalty notice, with no answer key", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    expect(await screen.findByText("Which keyword defines a function?")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent(/^(29|30):\d\d$/);
    expect(screen.getByText(/does not fail your test automatically/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/correct/i);
  });

  it("blocks copy, cut, paste and the right-click menu, and says so", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    await screen.findByText("Which keyword defines a function?");
    for (const type of ["copy", "cut", "paste", "contextmenu"]) {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      document.dispatchEvent(ev);
      expect(ev.defaultPrevented, type).toBe(true);
    }
    expect(await screen.findByText(/Copy and paste are turned off during this test/)).toBeInTheDocument();
  });

  it("warns when the applicant comes back after leaving the tab, without ending the test", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    await screen.findByText("Which keyword defines a function?");
    const hide = (hidden: boolean) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); };
    hide(true);
    hide(false);
    expect(await screen.findByText(/You left the test window/)).toBeInTheDocument();
    expect(screen.getByText(/1 time away so far/)).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Tab switches: 1" })).toHaveTextContent("Tab switches: 1");
    expect(screen.getByRole("timer")).toBeInTheDocument(); // still running, not submitted
    expect(post).not.toHaveBeenCalledWith(expect.stringContaining("/submit"), expect.anything(), expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/You left the test window/)).not.toBeInTheDocument();
  });

  it("autosaves a chosen answer with the session header and the original option id", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: { saved: 1 } });
    open();
    await userEvent.click(await screen.findByLabelText("def"));
    await waitFor(() => expect(put).toHaveBeenCalled(), { timeout: 4000 });
    const [url, body, cfg] = put.mock.calls[0] as [string, { answers: { question_id: number; selected_index: number }[] }, { headers: Record<string, string> }];
    expect(url).toBe("/attempts/11/answers");
    expect(body.answers[0]).toMatchObject({ question_id: 1, selected_index: 2 });
    expect(cfg.headers["X-Attempt-Session"]).toBe("sess-1");
  });

  it("keeps answers and shows an offline banner when saving fails", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    vi.spyOn(api, "put").mockRejectedValue(new Error("network"));
    open();
    await userEvent.click(await screen.findByLabelText("def"));
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent(/offline/i);
    expect(screen.getByLabelText("def")).toBeChecked();
  });

  it("lets the applicant write an essay, saves the text, and blocks a manual submit under the minimum words", async () => {
    const a = attempt();
    a.sections = [{ kind: "writing", title: "Writing", questions: [{ id: 7, section: "writing", position: 1, text: "Write an email asking for leave.", options: null, marks: 10, selected: null, marked: false, plays_used: 0, plays_allowed: null, recordings_used: 0, recordings_allowed: null, q_type: "email", text_answer: null, min_words: 5, max_words: 8 }] }];
    vi.spyOn(api, "get").mockResolvedValue({ data: a });
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    expect(await screen.findByText("Write an email asking for leave.")).toBeInTheDocument();
    const box = screen.getByLabelText(/your email/i);
    await userEvent.type(box, "Dear sir please grant");
    expect(screen.getByTestId("word-count")).toHaveTextContent("4 / 8 words");
    await waitFor(() => expect(put).toHaveBeenCalledWith("/attempts/11/answers", expect.objectContaining({ answers: [expect.objectContaining({ question_id: 7, text: "Dear sir please grant" })] }), expect.anything()), { timeout: 4000 });
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));
    expect(await screen.findByText(/it needs at least 5/i)).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit now" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Keep working" }));
    await userEvent.type(box, " me leave");
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit now" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/attempts/11/submit", null, expect.anything()));
  });

  it("reports a page reload to the reviewers when the test page comes back after one", async () => {
    sessionStorage.setItem("test-reload-11", "1"); // what the page leaves behind when it is reloaded
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    await screen.findByText("Which keyword defines a function?");
    await waitFor(() => {
      const call = post.mock.calls.find((c) => String(c[0]).endsWith("/attempts/11/events"));
      expect(call).toBeTruthy();
      expect(JSON.stringify(call![1])).toContain("page_reload");
    }, { timeout: 4000 });
    expect(sessionStorage.getItem("test-reload-11")).toBeNull();
  });

  it("leaves a note for the next load when the tab is closed or reloaded", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    await screen.findByText("Which keyword defines a function?");
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(sessionStorage.getItem("test-reload-11")).toBe("1");
    sessionStorage.removeItem("test-reload-11");
  });

  it("replaces Next with Submit now on the last question, and warns before the tab is closed", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    await screen.findByText("Which keyword defines a function?");
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    for (let i = 0; i < 50 && screen.queryByRole("button", { name: "Next" }); i++) await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    const buttons = screen.getAllByRole("button", { name: "Submit now" });
    await userEvent.click(buttons[0]);
    expect(await screen.findByText(/cannot change your answers after submitting/i)).toBeInTheDocument();
  });

  it("asks for confirmation before submitting", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Submit test" }));
    expect(screen.getByText(/cannot change your answers after submitting/i)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit now" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/attempts/11/submit", null, expect.anything()));
    expect(await screen.findByText(/has been submitted/i)).toBeInTheDocument();
  });

  it("disables recording until the sentence has been played and never shows the sentence text up front", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Question 2: not answered" }));
    expect(screen.getByRole("button", { name: /Record answer/ })).toBeDisabled();
    expect(screen.getByText(/2 play\(s\) left/)).toBeInTheDocument();
    expect(screen.getByText(/accent does not matter/i)).toBeInTheDocument();
  });

  it("tells the applicant when this window no longer owns the session", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/take/11"]}><ToastProvider><Routes><Route path="/take/:attemptId" element={<TestRunnerPage />} /></Routes></ToastProvider></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByText(/does not hold the session/i)).toBeInTheDocument();
  });
});

describe("Test runner: camera and tab switches", () => {
  const open = () => { sessionStorage.setItem("hireai-attempt-session-11", "sess-1"); return wrap("/take/11", "/take/:attemptId", <TestRunnerPage />); };

  it("shows the camera preview and the tab-switch count (continuing the server's count) in the header", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: { ...attempt(), tab_switches: 2 } });
    open();
    expect(await screen.findByText("Which keyword defines a function?")).toBeInTheDocument();
    expect(screen.getByTestId("camera-preview")).toBeInTheDocument();
    expect(screen.getByLabelText("Your camera preview")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Tab switches: 2" })).toBeInTheDocument();
  });

  it("hides the questions while the camera is off and brings them back when it is turned on", async () => {
    fake.allow = false;
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    expect(await screen.findByText("Your camera is off")).toBeInTheDocument();
    expect(screen.queryByText("Which keyword defines a function?")).not.toBeInTheDocument();
    expect(screen.getByRole("timer")).toBeInTheDocument(); // the clock keeps running
    fake.allow = true;
    await userEvent.click(screen.getByRole("button", { name: /Turn on camera/ }));
    expect(await screen.findByText("Which keyword defines a function?")).toBeInTheDocument();
  });

  it("hides the questions and reports it when the camera is unplugged mid-test", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    await screen.findByText("Which keyword defines a function?");
    act(() => fake.unplug());
    expect(await screen.findByText("Your camera is off")).toBeInTheDocument();
    expect(screen.queryByText("Which keyword defines a function?")).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /Turn on camera/ }));
    expect(await screen.findByText("Which keyword defines a function?")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalledWith(expect.stringContaining("/submit"), expect.anything(), expect.anything()); // nothing is failed or submitted
  });

  it("has the instructions on the side panel", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: attempt() });
    open();
    await screen.findByText("Which keyword defines a function?");
    expect(screen.getByText("Important instructions")).toBeInTheDocument();
    expect(screen.getByText(/Tab switching is monitored/)).toBeInTheDocument();
  });
});
