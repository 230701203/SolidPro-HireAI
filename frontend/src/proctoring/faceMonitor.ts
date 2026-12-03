/**
 * Extension point for face monitoring. Nothing is analysed today: the default monitor does nothing.
 *
 * To add face checks later, implement `FaceMonitor` (e.g. with a face-detection model run in the browser) and return it
 * from `getFaceMonitor()`. The camera preview calls `start` with the live <video> element and `stop` when the camera
 * goes away. Whatever the monitor reports through `onEvent` is sent to the reviewers as an informational test event
 * ("no_face", "multiple_faces", ...; the server already accepts these kinds). It never ends or fails a test by itself.
 */
export type FaceEventKind = "no_face" | "multiple_faces";

export interface FaceMonitor {
  start(video: HTMLVideoElement, onEvent: (kind: FaceEventKind) => void): void;
  stop(): void;
}

export const noopFaceMonitor: FaceMonitor = { start() { /* not enabled yet */ }, stop() { /* not enabled yet */ } };

export function getFaceMonitor(): FaceMonitor {
  return noopFaceMonitor;
}
