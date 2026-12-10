import { useEffect, useRef } from "react";
import { api } from "@/services/api";
import { capturePhoto } from "./snapshot";
import type { FaceStatus } from "./faceMonitor";

const PERIOD_MS = 90_000;
const PROBLEM_GAP_MS = 30_000;
const PROBLEMS: FaceStatus[] = ["no_face", "multiple_faces", "camera_covered"];

/**
 * During a test, sends the reviewers a small still picture from the camera: one at the start, one about every
 * 90 seconds, and one when a face problem is first flagged (at most one per 30 seconds). Failures are silent:
 * a picture that cannot be sent never disturbs the test.
 */
export function useSnapshots(o: { stream: MediaStream | null; attemptId: number; headers: Record<string, string>; face: FaceStatus; enabled: boolean }) {
  const { stream, attemptId, headers, face, enabled } = o;
  const last = useRef(0);
  const sentStart = useRef(false);
  const busy = useRef(false);

  const take = useRef(async (_reason: string) => {});
  take.current = async (reason: string) => {
    if (!stream || busy.current) return;
    busy.current = true;
    try {
      const blob = await capturePhoto(stream);
      if (!blob) return;
      const fd = new FormData();
      fd.append("file", blob, "snapshot.jpg");
      fd.append("reason", reason);
      last.current = Date.now();
      await api.post(`/attempts/${attemptId}/snapshots`, fd, { headers });
    } catch { /* informational only */ } finally { busy.current = false; }
  };

  const ready = enabled && !!stream;
  useEffect(() => {
    if (!ready) return;
    if (!sentStart.current) { sentStart.current = true; const t = window.setTimeout(() => void take.current("start"), 1500); return () => window.clearTimeout(t); }
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const t = window.setInterval(() => void take.current("periodic"), PERIOD_MS);
    return () => window.clearInterval(t);
  }, [ready]);
  useEffect(() => {
    if (ready && PROBLEMS.includes(face) && Date.now() - last.current > PROBLEM_GAP_MS) void take.current(face);
  }, [ready, face]);
}
