import type { ReactElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import ScheduleDetailPage from "@/pages/scheduling/ScheduleDetailPage";
import SystemCheckPage from "@/pages/tests/SystemCheckPage";
import { api } from "@/services/api";
import { stopCamera } from "@/proctoring/camera";
import type { MonitoringSummary } from "@/types";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role: "admin" }, hasPermission: () => true, loading: false }) }));

function wrap(path: string, route: string, el: ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><ToastProvider><Routes><Route path={route} element={el} /></Routes></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}
const mon = (over: Partial<MonitoringSummary> = {}): MonitoringSummary => ({ tab_switches: 0, camera_off: 0, camera_denied: 0, copy_paste: 0, offline: 0, fullscreen_exits: 0, mic_problems: 0, face_events: 0, camera_covered: 0, reloads: 0, flagged: false, flag_reasons: [], ...over });
const sched = (monitoring: MonitoringSummary | null) => ({
  id: 9, application_id: 1, candidate_name: "Asha", opening_title: "Dev", assessment_title: "Dev test", status: "completed", window_start: "2026-11-20T09:00:00Z", window_end: "2026-11-21T09:00:00Z",
  duration_minutes: 45, pending_reschedule: false, attempt_status: "submitted", monitoring_flagged: !!monitoring?.flagged, assessment_id: 1, version: 1, is_mock: false, instructions: null,
  link_expires_at: "2026-11-21T09:00:00Z", accepted_at: null, cancelled_at: null, cancel_reason: null, candidate_email: "a@x.com", reschedules: [], events: [], attempt: null,
  can_edit: false, can_manage: false, evaluation_id: null, invite_link: null, monitoring,
});

beforeEach(() => { vi.restoreAllMocks(); stopCamera(); });

describe("Monitoring summary (reviewer)", () => {
  it("shows counts, flag reasons and says it never auto-rejects", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: sched(mon({ tab_switches: 6, flagged: true, flag_reasons: ["left the test tab: 6 times (flag at 5)"] })) });
    wrap("/schedules/9", "/schedules/:id", <ScheduleDetailPage />);
    expect(await screen.findByText("Monitoring summary")).toBeInTheDocument();
    expect(screen.getByText("Needs a closer look")).toBeInTheDocument();
    expect(screen.getByText(/left the test tab: 6 times/)).toBeInTheDocument();
    expect(screen.getByText(/never fails, rejects or changes a score/)).toBeInTheDocument();
  });
  it("is calm when nothing is unusual and absent before an attempt", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({ data: sched(mon()) });
    const { unmount } = wrap("/schedules/9", "/schedules/:id", <ScheduleDetailPage />);
    expect(await screen.findByText("Nothing unusual")).toBeInTheDocument();
    unmount();
    get.mockResolvedValue({ data: sched(null) });
    wrap("/schedules/9", "/schedules/:id", <ScheduleDetailPage />);
    await screen.findByText("Activity");
    expect(screen.queryByText("Monitoring summary")).not.toBeInTheDocument();
  });
});

describe("System check (candidate)", () => {
  function devices(opts: { camera?: boolean; mic?: boolean } = {}) {
    const track = { stop: vi.fn(), addEventListener: () => undefined };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    const getUserMedia = vi.fn(async (c: MediaStreamConstraints) => { if (c.video ? opts.camera === false : opts.mic === false) throw new Error("denied"); return stream; });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    return { track };
  }
  const status = (name: string) => screen.getByTestId(`status-${name}`).textContent;

  it("passes the camera and reports a blocked microphone with a fix tip", async () => {
    devices({ mic: false });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, headers: new Headers({ Date: new Date().toUTCString() }) })));
    wrap("/system-check", "/system-check", <SystemCheckPage />);
    await userEvent.click(screen.getByRole("button", { name: "Run all checks" }));
    await waitFor(() => expect(status("Camera")).toBe("Good"));
    await waitFor(() => expect(status("Microphone")).toBe("Problem"));
    expect(screen.getByText(/Microphone blocked or not found/)).toBeInTheDocument();
    await waitFor(() => expect(status("Connection")).toBe("Good"));
    expect(screen.getByRole("status")).toHaveTextContent("Something needs fixing");
    vi.unstubAllGlobals();
  });

  it("warns about a skewed clock, confirms the speaker by the person's answer, and releases the camera on leaving", async () => {
    const { track } = devices();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, headers: new Headers({ Date: new Date(Date.now() - 600_000).toUTCString() }) })));
    const { unmount } = wrap("/system-check", "/system-check", <SystemCheckPage />);
    await userEvent.click(screen.getAllByRole("button", { name: "Check" })[2]); // Browser, Microphone, Connection
    await waitFor(() => expect(status("Connection")).toBe("Check this"));
    expect(screen.getByText(/device clock is about/)).toBeInTheDocument();
    // No AudioContext in jsdom: the speaker test says so instead of crashing.
    await userEvent.click(screen.getByRole("button", { name: "Play tone" }));
    expect(status("Speakers")).toBe("Problem");
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(status("Camera")).toBe("Good"));
    unmount();
    expect(track.stop).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
