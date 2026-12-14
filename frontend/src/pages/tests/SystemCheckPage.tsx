import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { canRecordAudio } from "@/utils/speech";
import { Link } from "react-router-dom";
import { CheckCircle2, CircleDashed, Loader2, TriangleAlert, XCircle } from "lucide-react";
import { Button, Card, PageHeader } from "@/components/ui";
import CameraPreview from "@/components/CameraPreview";
import { cameraSupported, useCamera } from "@/proctoring/camera";
import { FACE_WARNINGS, type FaceState } from "@/proctoring/faceMonitor";

type Result = "idle" | "running" | "pass" | "warn" | "fail";
const ICON: Record<Result, ReactNode> = {
  idle: <CircleDashed className="size-5 text-slate-400" aria-hidden />,
  running: <Loader2 className="size-5 animate-spin text-brand-600" aria-hidden />,
  pass: <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />,
  warn: <TriangleAlert className="size-5 text-amber-600" aria-hidden />,
  fail: <XCircle className="size-5 text-red-600" aria-hidden />,
};
const LABEL: Record<Result, string> = { idle: "Not checked", running: "Checking", pass: "Good", warn: "Check this", fail: "Problem" };

function Row({ title, result, children, action }: { title: string; result: Result; children?: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
      <div className="flex items-center gap-3 sm:w-64">
        {ICON[result]}
        <div><p className="text-sm font-medium text-slate-900">{title}</p><p className="text-xs text-slate-500" data-testid={`status-${title}`}>{LABEL[result]}</p></div>
      </div>
      <div className="min-w-0 flex-1 text-sm text-slate-600">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </li>
  );
}

type AudioCtor = typeof AudioContext;
const audioCtor = (): AudioCtor | undefined => (typeof window === "undefined" ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext);

/** A pre-test check the candidate can run at any time. Nothing is recorded or uploaded; every device is released on leaving. */
export default function SystemCheckPage() {
  const cam = useCamera();
  const [face, setFace] = useState<FaceState>({ status: "starting", boxes: [] });
  const [browser, setBrowser] = useState<{ result: Result; missing: string[] }>({ result: "idle", missing: [] });
  const [mic, setMic] = useState<{ result: Result; level: number; note: string }>({ result: "idle", level: 0, note: "" });
  const [speaker, setSpeaker] = useState<{ result: Result; note: string }>({ result: "idle", note: "" });
  const [net, setNet] = useState<{ result: Result; note: string }>({ result: "idle", note: "" });
  const micStop = useRef<(() => void) | null>(null);
  const alive = useRef(true);

  useEffect(() => { alive.current = true; return () => { alive.current = false; micStop.current?.(); cam.stop(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const checkBrowser = useCallback(() => {
    const missing: string[] = [];
    if (!cameraSupported()) missing.push("camera and microphone access (use a current Chrome, Edge, Firefox or Safari, over a secure https page)");
    if (!canRecordAudio()) missing.push("audio recording (needed for speaking questions)");
    if (!audioCtor()) missing.push("audio playback");
    setBrowser({ result: missing.length ? "fail" : "pass", missing });
  }, []);

  const checkMic = useCallback(async () => {
    micStop.current?.();
    if (!cameraSupported()) { setMic({ result: "fail", level: 0, note: "This browser cannot use a microphone." }); return; }
    setMic({ result: "running", level: 0, note: "Allow microphone access, then say a few words." });
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      if (alive.current) setMic({ result: "fail", level: 0, note: "Microphone blocked or not found. Click the lock icon in the address bar, allow the microphone, then check again." });
      return;
    }
    if (!alive.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    const Ctx = audioCtor();
    let ctx: AudioContext | undefined; let timer: ReturnType<typeof setInterval> | undefined; let heard = false;
    const stop = () => { if (timer) clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); void ctx?.close?.().catch(() => undefined); micStop.current = null; };
    micStop.current = stop;
    if (!Ctx) { stop(); setMic({ result: "warn", level: 0, note: "The microphone works, but this browser cannot show a level meter." }); return; }
    try {
      ctx = new Ctx();
      const an = ctx.createAnalyser(); an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      let ticks = 0;
      timer = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        const level = Math.min(100, Math.round((peak / 128) * 250));
        if (level > 12) heard = true;
        ticks += 1;
        if (!alive.current) return;
        if (heard) setMic({ result: "pass", level, note: "We can hear you." });
        else if (ticks > 40) setMic({ result: "warn", level, note: "No sound picked up. Check the microphone is not muted and the right one is selected, then speak again." });
        else setMic({ result: "running", level, note: "Say a few words…" });
      }, 100);
    } catch { stop(); setMic({ result: "warn", level: 0, note: "The microphone works, but the level meter could not start." }); }
  }, []);

  const playTone = useCallback(() => {
    const Ctx = audioCtor();
    if (!Ctx) { setSpeaker({ result: "fail", note: "This browser cannot play audio." }); return; }
    try {
      const ctx = new Ctx(); const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.frequency.value = 440; gain.gain.value = 0.15; osc.connect(gain); gain.connect(ctx.destination); osc.start();
      setSpeaker({ result: "running", note: "Playing a short tone. Did you hear it?" });
      setTimeout(() => { osc.stop(); void ctx.close?.().catch(() => undefined); }, 1200);
    } catch { setSpeaker({ result: "fail", note: "The tone could not be played. Check your sound output." }); }
  }, []);

  const checkNet = useCallback(async () => {
    setNet({ result: "running", note: "Measuring…" });
    const times: number[] = []; let drift: number | null = null;
    try {
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        const r = await fetch("/api/health", { cache: "no-store" });
        if (!r.ok) throw new Error("bad status");
        times.push(performance.now() - t0);
        const d = r.headers.get("Date");
        if (d && drift === null) drift = Math.abs(Date.now() - new Date(d).getTime()) / 1000;
      }
    } catch { if (alive.current) setNet({ result: "fail", note: "Could not reach the server. Check your internet connection or VPN." }); return; }
    if (!alive.current) return;
    const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    const slow = avg > 800; const skewed = drift !== null && drift > 120;
    const parts = [`Response time about ${avg} ms.`];
    if (slow) parts.push("This is slow; close other downloads or move closer to your router.");
    if (skewed) parts.push(`Your device clock is about ${Math.round(drift!)} s off. Turn on automatic time, because the test timer follows the server clock.`);
    setNet({ result: slow || skewed ? "warn" : "pass", note: parts.join(" ") });
  }, []);

  const runAll = () => { checkBrowser(); void cam.start(); void checkMic(); void checkNet(); };

  const camResult: Result = cam.status === "on" ? "pass" : cam.status === "requesting" ? "running" : cam.status === "idle" ? "idle" : "fail";
  const camNote = { idle: "Turn the camera on to see yourself.", requesting: "Allow camera access when your browser asks.", on: "Your face should be clearly visible and well lit. This view stays on your device.",
    denied: "Camera blocked. Click the lock icon in the address bar, allow the camera, then try again.", unsupported: "This browser cannot use a camera.", lost: "The camera stopped. Reconnect it or close other apps using it." }[cam.status];
  const results = [browser.result, camResult, mic.result, speaker.result, net.result];
  const done = results.every((r) => r === "pass" || r === "warn");
  const bad = results.some((r) => r === "fail");

  return (
    <>
      <PageHeader title="System check" description="Make sure your camera, microphone, speakers and connection are ready before the test." actions={<Link to="/my-tests" className="text-sm text-brand-700 hover:underline">← My tests</Link>} />
      <Card className="p-5">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <Button onClick={runAll}>Run all checks</Button>
          <p className="text-sm text-slate-600" role="status">
            {bad ? "Something needs fixing before you start." : done ? "You look ready. Checks are guidance only and do not affect your result." : "Nothing is recorded or uploaded during this check."}
          </p>
        </div>
        <ul className="divide-y divide-slate-100">
          <Row title="Browser" result={browser.result} action={<Button variant="secondary" onClick={checkBrowser}>Check</Button>}>
            {browser.result === "idle" ? "Checks the features the test needs." : browser.missing.length ? <>Missing: <ul className="list-disc pl-5">{browser.missing.map((m) => <li key={m}>{m}</li>)}</ul></> : "Your browser supports everything the test needs."}
          </Row>
          <Row title="Camera" result={camResult} action={cam.status === "on" ? <Button variant="secondary" onClick={cam.stop}>Turn off</Button> : <Button variant="secondary" onClick={() => void cam.start()}>Turn on</Button>}>
            <div className="flex items-center gap-3"><CameraPreview stream={cam.stream} className="h-[108px] w-36" onFaceState={setFace} /><div><p>{camNote}</p>{cam.status === "on" && FACE_WARNINGS[face.status] && <p className="mt-1 text-amber-700" role="alert">{FACE_WARNINGS[face.status]}</p>}{cam.status === "on" && face.status === "ok" && <p className="mt-1 text-emerald-700">Face detected.</p>}</div></div>
          </Row>
          <Row title="Microphone" result={mic.result} action={<Button variant="secondary" onClick={() => void checkMic()}>Check</Button>}>
            {mic.result === "idle" ? "Speak and watch the meter move." : (
              <div><div className="mb-1 h-2 w-full max-w-xs overflow-hidden rounded-full bg-slate-200" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mic.level}><div className="h-full bg-emerald-500 transition-all" style={{ width: `${mic.level}%` }} /></div><p>{mic.note}</p></div>
            )}
          </Row>
          <Row title="Speakers" result={speaker.result} action={<Button variant="secondary" onClick={playTone}>Play tone</Button>}>
            {speaker.result === "idle" ? "Play a short tone and confirm you can hear it." : (
              <div className="flex flex-wrap items-center gap-3"><p>{speaker.note}</p>
                {speaker.result === "running" && <><Button variant="secondary" onClick={() => setSpeaker({ result: "pass", note: "Sound works." })}>I heard it</Button><Button variant="secondary" onClick={() => setSpeaker({ result: "fail", note: "No sound heard. Turn up the volume, unmute, or choose another output device, then play again." })}>I didn't hear it</Button></>}
              </div>
            )}
          </Row>
          <Row title="Connection" result={net.result} action={<Button variant="secondary" onClick={() => void checkNet()}>Check</Button>}>
            {net.result === "idle" ? "Measures how quickly the server responds and whether your clock is correct." : net.note}
          </Row>
        </ul>
      </Card>
    </>
  );
}
