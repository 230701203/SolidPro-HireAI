import { describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { frameStats, looksCovered } from "@/proctoring/frameCheck";
import { createTracker, setFaceMonitorFactory, type FaceHandlers } from "@/proctoring/faceMonitor";
import CameraPreview from "@/components/CameraPreview";

const frame = (v: (i: number) => number, n = 64) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) a.set([v(i), v(i), v(i), 255], i * 4); return a; };

describe("frameCheck", () => {
  it("treats black and flat frames as covered, a normal picture as not", () => {
    expect(looksCovered(frameStats(frame(() => 2)))).toBe(true);
    expect(looksCovered(frameStats(frame(() => 128)))).toBe(true);
    expect(looksCovered(frameStats(frame((i) => 60 + (i % 8) * 20)))).toBe(false);
  });
});

describe("tracker", () => {
  it("needs a problem to last before reporting it, once", () => {
    const t = createTracker(3000);
    expect(t.update("ok", 0).status).toBe("starting");
    expect(t.update("ok", 600).status).toBe("ok");
    expect(t.update("no_face", 1000)).toEqual({ status: "ok", event: null });
    expect(t.update("no_face", 3900)).toEqual({ status: "ok", event: null });
    expect(t.update("no_face", 4100)).toEqual({ status: "no_face", event: "no_face" });
    expect(t.update("no_face", 9000)).toEqual({ status: "no_face", event: null });
    t.update("ok", 9100);
    expect(t.update("ok", 9700).status).toBe("ok");
  });
  it("a brief glance away does not count", () => {
    const t = createTracker(3000);
    t.update("ok", 0); t.update("ok", 600);
    t.update("multiple_faces", 1000); t.update("ok", 1500);
    expect(t.update("ok", 2200).status).toBe("ok");
  });
});

describe("CameraPreview overlay", () => {
  it("draws a box per face and flags a covered camera", () => {
    let h!: FaceHandlers;
    setFaceMonitorFactory(() => ({ start: (_v, handlers) => { h = handlers; }, stop() {} }));
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    render(<CameraPreview stream={stream} />);
    act(() => h.onState({ status: "ok", boxes: [{ x: 0.3, y: 0.2, w: 0.3, h: 0.4 }] }));
    expect(screen.getByTestId("face-boxes").querySelectorAll("rect")).toHaveLength(1);
    act(() => h.onState({ status: "camera_covered", boxes: [] }));
    expect(screen.queryByTestId("face-boxes")).toBeNull();
    expect(screen.getByTestId("face-covered")).toBeInTheDocument();
    setFaceMonitorFactory(null);
  });
});
