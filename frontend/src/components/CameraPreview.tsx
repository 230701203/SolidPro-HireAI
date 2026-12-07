import { useEffect, useRef, useState } from "react";
import { CameraOff } from "lucide-react";
import { getFaceMonitor, type FaceEventKind, type FaceState } from "@/proctoring/faceMonitor";

/** Small live (mirrored) view of the applicant's own camera. Local only: nothing is recorded or uploaded. */
export default function CameraPreview({ stream, className = "h-[72px] w-24", onFaceEvent, onFaceState }: { stream: MediaStream | null; className?: string; onFaceEvent?: (k: FaceEventKind) => void; onFaceState?: (s: FaceState) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [face, setFace] = useState<FaceState>({ status: "starting", boxes: [] });
  const [dims, setDims] = useState({ w: 4, h: 3 });
  const evRef = useRef(onFaceEvent); evRef.current = onFaceEvent;
  const stRef = useRef(onFaceState); stRef.current = onFaceState;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    if (!stream) return;
    const playing = v.play?.();
    if (playing && typeof playing.catch === "function") playing.catch(() => undefined);
    const monitor = getFaceMonitor();
    monitor.start(v, {
      onEvent: (k) => evRef.current?.(k),
      onState: (st) => { if (v.videoWidth) setDims({ w: v.videoWidth, h: v.videoHeight }); setFace(st); stRef.current?.(st); },
    });
    return () => { monitor.stop(); const reset = { status: "starting" as const, boxes: [] }; setFace(reset); stRef.current?.(reset); };
  }, [stream]);

  const one = face.boxes.length === 1;
  const stroke = one ? "#10b981" : "#f59e0b";

  return (
    <div className={`relative shrink-0 overflow-hidden rounded-xl bg-slate-900 ring-2 ${stream ? "ring-emerald-500" : "ring-red-500"} ${className}`} data-testid="camera-preview">
      {stream
        ? <video ref={ref} autoPlay muted playsInline aria-label="Your camera preview" className="size-full -scale-x-100 object-cover" />
        : <div className="flex size-full items-center justify-center text-slate-400" role="img" aria-label="Camera is off"><CameraOff className="size-6" aria-hidden /></div>}
      {stream && face.boxes.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 size-full -scale-x-100" viewBox={`0 0 ${dims.w} ${dims.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden data-testid="face-boxes">
          {face.boxes.map((b, i) => <rect key={i} x={b.x * dims.w} y={b.y * dims.h} width={b.w * dims.w} height={b.h * dims.h} fill="none" stroke={stroke} strokeWidth={Math.max(dims.w, dims.h) / 70} rx={dims.w / 100} />)}
        </svg>
      )}
      {stream && face.status === "camera_covered" && <span className="absolute inset-x-0 bottom-0 bg-red-600/90 px-1 text-center text-[10px] font-medium leading-4 text-white" data-testid="face-covered">Covered</span>}
      <span className={`absolute left-1.5 top-1.5 size-2 rounded-full ${stream ? "bg-emerald-400" : "bg-red-500"}`} aria-hidden />
    </div>
  );
}
