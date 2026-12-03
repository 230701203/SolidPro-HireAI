import { useSyncExternalStore } from "react";

/**
 * One shared camera for the whole test flow. The applicant turns it on while reading the instructions, and the same
 * stream keeps running into the test (a module-level store survives the page change; a reload starts again).
 * Nothing is recorded or uploaded: the video only feeds the small preview in the browser.
 */
export type CameraStatus = "idle" | "requesting" | "on" | "denied" | "unsupported" | "lost";
export interface CameraState { status: CameraStatus; stream: MediaStream | null }

let state: CameraState = { status: "idle", stream: null };
let generation = 0; // bumped by stopCamera so a permission prompt answered after leaving the page cannot leave the camera running
const listeners = new Set<() => void>();
const set = (next: CameraState) => { state = next; listeners.forEach((l) => l()); };

export function cameraSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export async function startCamera(): Promise<CameraStatus> {
  if (state.status === "on" || state.status === "requesting") return state.status;
  if (!cameraSupported()) { set({ status: "unsupported", stream: null }); return "unsupported"; }
  set({ status: "requesting", stream: null });
  const mine = generation;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false });
    if (mine !== generation) { stream.getTracks().forEach((t) => t.stop()); return "idle"; }
    const track = stream.getVideoTracks()[0];
    // Unplugged, revoked from the address bar, or taken by another app: the preview goes dark and the test must pause.
    track?.addEventListener("ended", () => { if (state.stream === stream) set({ status: "lost", stream: null }); });
    set({ status: "on", stream });
    return "on";
  } catch {
    if (mine !== generation) return "idle";
    set({ status: "denied", stream: null });
    return "denied";
  }
}

export function stopCamera(): void {
  generation += 1;
  state.stream?.getTracks().forEach((t) => t.stop());
  set({ status: "idle", stream: null });
}

export function useCamera(): CameraState & { start: () => Promise<CameraStatus>; stop: () => void } {
  const s = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state, () => state);
  return { ...s, start: startCamera, stop: stopCamera };
}
