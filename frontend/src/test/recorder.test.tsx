import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import TestRunnerPage from "@/pages/tests/TestRunnerPage";
import { api } from "@/services/api";
import { stopCamera } from "@/proctoring/camera";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role: "applicant" }, hasPermission: () => true, loading: false }) }));

const attempt = () => ({
  id: 11, status: "in_progress", assessment_title: "Speaking", started_at: new Date().toISOString(), deadline_at: new Date(Date.now() + 3600e3).toISOString(),
  server_now: new Date().toISOString(), submitted_at: null, session_id: "sess-1", rs_record_seconds: 20, tab_switches: 0,
  sections: [{ kind: "repeat_sentence", title: "Repeat the Sentence", questions: [{ id: 9, section: "repeat_sentence", position: 1, text: null, options: null, marks: 2, selected: null, marked: false, plays_used: 1, plays_allowed: 2, recordings_used: 0, recordings_allowed: 2 }] }],
});

let audioBytes = 2000;
let micError: string | null = null;
class FakeRecorder {
  static isTypeSupported = () => true;
  state = "inactive"; mimeType = "audio/webm"; ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror: (() => void) | null = null;
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; if (audioBytes) this.ondataavailable?.({ data: new Blob(["x".repeat(audioBytes)]) }); this.onstop?.(); }
}
function devices() {
  const track = { stop: vi.fn(), addEventListener: vi.fn() };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn(async (c: MediaStreamConstraints) => { if (c.audio && micError) throw Object.assign(new Error(micError), { name: micError }); return stream; }) } });
}
function open() {
  sessionStorage.setItem("hireai-attempt-session-11", "sess-1");
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/take/11"]}><ToastProvider><Routes><Route path="/take/:attemptId" element={<TestRunnerPage />} /></Routes></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Repeat the Sentence recorder", () => {
  beforeEach(() => { vi.restoreAllMocks(); stopCamera(); audioBytes = 2000; micError = null; devices(); vi.stubGlobal("MediaRecorder", FakeRecorder); vi.spyOn(api, "get").mockResolvedValue({ data: attempt() }); });
  afterEach(() => vi.unstubAllGlobals());

  it("records, stops and uploads the answer", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    await userEvent.click(await screen.findByRole("button", { name: /Record answer/ }));
    expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 600)); // long enough to count as an answer
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/attempts/11/questions/9/recording", expect.any(FormData), expect.anything()));
    expect(await screen.findByText("Recording saved.")).toBeInTheDocument();
  });

  it("says when there is no microphone, in plain words", async () => {
    micError = "NotFoundError";
    open();
    await userEvent.click(await screen.findByRole("button", { name: /Record answer/ }));
    expect(await screen.findByText(/No microphone was found/)).toBeInTheDocument();
  });

  it("says when another app is using the microphone", async () => {
    micError = "NotReadableError";
    open();
    await userEvent.click(await screen.findByRole("button", { name: /Record answer/ }));
    expect(await screen.findByText(/in use by another app/)).toBeInTheDocument();
  });

  it("does not upload an empty recording and says it did not use an attempt", async () => {
    audioBytes = 0;
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open();
    await userEvent.click(await screen.findByRole("button", { name: /Record answer/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(await screen.findByText(/Nothing was recorded/)).toHaveTextContent("did not use up an attempt");
    expect(post).not.toHaveBeenCalledWith(expect.stringContaining("/recording"), expect.anything(), expect.anything());
  });

  it("explains that recording needs a secure page when the browser hides the microphone API", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
    open();
    await userEvent.click(await screen.findByRole("button", { name: /Record answer/ }));
    expect(await screen.findByText(/secure page \(https, or localhost\)/)).toBeInTheDocument();
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  });
});
