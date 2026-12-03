import { useEffect, useRef } from "react";
import { CameraOff } from "lucide-react";
import { getFaceMonitor, type FaceEventKind } from "@/proctoring/faceMonitor";

/** Small live (mirrored) view of the applicant's own camera. Local only: nothing is recorded or uploaded. */
export default function CameraPreview({ stream, className = "h-[72px] w-24", onFaceEvent }: { stream: MediaStream | null; className?: string; onFaceEvent?: (k: FaceEventKind) => void }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    if (!stream) return;
    const playing = v.play?.();
    if (playing && typeof playing.catch === "function") playing.catch(() => undefined);
    const monitor = getFaceMonitor();
    monitor.start(v, (k) => onFaceEvent?.(k));
    return () => monitor.stop();
  }, [stream, onFaceEvent]);

  return (
    <div className={`relative shrink-0 overflow-hidden rounded-xl bg-slate-900 ring-2 ${stream ? "ring-emerald-500" : "ring-red-500"} ${className}`} data-testid="camera-preview">
      {stream
        ? <video ref={ref} autoPlay muted playsInline aria-label="Your camera preview" className="size-full -scale-x-100 object-cover" />
        : <div className="flex size-full items-center justify-center text-slate-400" role="img" aria-label="Camera is off"><CameraOff className="size-6" aria-hidden /></div>}
      <span className={`absolute left-1.5 top-1.5 size-2 rounded-full ${stream ? "bg-emerald-400" : "bg-red-500"}`} aria-hidden />
    </div>
  );
}
