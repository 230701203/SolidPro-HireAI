import { frameStats, looksCovered } from "./frameCheck";

/** Events reported to reviewers. Information only: they never fail or change a test. */
export type FaceEventKind = "no_face" | "multiple_faces" | "camera_covered";
export type FaceStatus = "starting" | "ok" | "no_face" | "multiple_faces" | "camera_covered" | "unavailable";
/** A face box as fractions (0..1) of the video picture. */
export interface FaceBox { x: number; y: number; w: number; h: number }
export interface FaceState { status: FaceStatus; boxes: FaceBox[] }
export interface FaceHandlers { onEvent: (kind: FaceEventKind) => void; onState: (s: FaceState) => void }
export interface FaceMonitor { start(video: HTMLVideoElement, h: FaceHandlers): void; stop(): void }

export const noopFaceMonitor: FaceMonitor = { start() {}, stop() {} };

/** Turns raw per-frame observations into a steady status: a problem must last `holdMs` before it is shown or reported (once). */
export function createTracker(holdMs = 3000) {
  let current: FaceStatus = "starting";
  let candidate: FaceStatus = "starting";
  let since = 0;
  return {
    /** Returns the (possibly new) status and the event to report when the status has just become a problem. */
    update(observed: FaceStatus, now: number): { status: FaceStatus; event: FaceEventKind | null } {
      if (observed !== candidate) { candidate = observed; since = now; }
      const wait = observed === "ok" ? 500 : holdMs;
      if (candidate !== current && now - since >= wait) {
        current = candidate;
        const event = current === "no_face" || current === "multiple_faces" || current === "camera_covered" ? current : null;
        return { status: current, event };
      }
      return { status: current, event: null };
    },
  };
}

const MODEL_URL = "/models";
const INTERVAL_MS = 250;

/** On-device detection (tiny face detector, run in this browser). No picture is stored or sent anywhere. */
export function createFaceApiMonitor(): FaceMonitor {
  let timer: number | undefined;
  let stopped = true;
  return {
    start(video, { onEvent, onState }) {
      stopped = false;
      const tracker = createTracker();
      const canvas = document.createElement("canvas");
      canvas.width = 32; canvas.height = 24;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let shown: FaceStatus = "starting";
      void (async () => {
        let faceapi: typeof import("@vladmandic/face-api");
        try {
          faceapi = await import("@vladmandic/face-api");
          await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
        } catch {
          if (!stopped) onState({ status: "unavailable", boxes: [] });
          return;
        }
        const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
        const tick = async () => {
          if (stopped) return;
          try {
            if (!document.hidden && video.videoWidth && video.readyState >= 2 && ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const covered = looksCovered(frameStats(ctx.getImageData(0, 0, canvas.width, canvas.height).data));
              let boxes: FaceBox[] = [];
              let observed: FaceStatus = "camera_covered";
              if (!covered) {
                const found = await faceapi.detectAllFaces(video, opts);
                if (stopped) return;
                const W = video.videoWidth, H = video.videoHeight;
                boxes = found.map((d) => ({ x: d.box.x / W, y: d.box.y / H, w: d.box.width / W, h: d.box.height / H }));
                observed = boxes.length === 0 ? "no_face" : boxes.length > 1 ? "multiple_faces" : "ok";
              }
              const r = tracker.update(observed, Date.now());
              shown = r.status;
              if (r.event) onEvent(r.event);
              onState({ status: shown, boxes: shown === "camera_covered" ? [] : boxes });
            }
          } catch { /* a bad frame is skipped */ }
          if (!stopped) timer = window.setTimeout(tick, INTERVAL_MS);
        };
        void tick();
      })();
    },
    stop() { stopped = true; if (timer !== undefined) window.clearTimeout(timer); },
  };
}

let factory: () => FaceMonitor = createFaceApiMonitor;
/** Tests swap the detector for a fake one. */
export function setFaceMonitorFactory(f: (() => FaceMonitor) | null) { factory = f ?? createFaceApiMonitor; }
export function getFaceMonitor(): FaceMonitor { return factory(); }

export const FACE_WARNINGS: Partial<Record<FaceStatus, string>> = {
  camera_covered: "Your camera looks covered or blocked. Please uncover the lens.",
  no_face: "We can't see your face. Please sit in front of the camera with your face in view.",
  multiple_faces: "More than one face is visible. Only you should be in view during the test.",
};
