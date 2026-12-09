import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Mic, RotateCcw, Volume2 } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { Alert, Button, Card, ErrorState, PageHeader, Spinner } from "@/components/ui";
import CameraPreview from "@/components/CameraPreview";
import { cameraSupported, useCamera } from "@/proctoring/camera";
import { FACE_WARNINGS, type FaceState } from "@/proctoring/faceMonitor";
import { micProblem, recorderType, speak } from "@/utils/speech";
import type { MockScore, MockTest } from "@/types";

type Phase = "intro" | "run" | "result";

/** One Repeat-the-Sentence practice item. The recording stays in this browser tab only: it is never uploaded or scored. */
function SentencePractice({ sentence, seconds }: { sentence: string; seconds: number }) {
  const [recording, setRecording] = useState(false);
  const [left, setLeft] = useState(seconds);
  const [url, setUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);
  useEffect(() => () => { stop(); }, [stop]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const record = async () => {
    setMsg(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMsg(window.isSecureContext === false ? "Recording only works on a secure page (https, or localhost)." : "This browser cannot record audio. Use a current Chrome, Edge, Firefox or Safari.");
      return;
    }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { setMsg(micProblem(e)); return; }
    const chunks: Blob[] = [];
    let r: MediaRecorder;
    try { const type = recorderType(); r = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream); } catch {
      stream.getTracks().forEach((t) => t.stop()); setMsg("Your browser could not start recording. Try another browser."); return;
    }
    const startedAt = Date.now();
    rec.current = r;
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      if (blob.size < 500 || Date.now() - startedAt < 500) { setMsg("Nothing was recorded. Check your microphone is on, press Record, and speak before pressing Stop."); return; }
      setUrl(URL.createObjectURL(blob));
    };
    r.start();
    setRecording(true);
    setLeft(seconds);
    timer.current = window.setInterval(() => setLeft((v) => { if (v <= 1) { stop(); return 0; } return v - 1; }), 1000);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">Listen to the sentence, then repeat it aloud exactly as you heard it. Accent does not matter. Practice as often as you like.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => { if (!speak(sentence)) setMsg("Your browser cannot speak the sentence aloud. Try Chrome, Edge or Safari."); }} disabled={recording}><Volume2 className="size-4" /> Play sentence</Button>
        {!recording ? (
          <Button onClick={() => void record()}><Mic className="size-4" /> {url ? "Record again" : "Record answer"}</Button>
        ) : (
          <>
            <span className="inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1 text-sm font-medium text-red-700" role="status"><span className="size-2 animate-pulse rounded-full bg-red-600" /> Recording… {left}s left</span>
            <Button variant="secondary" onClick={stop}>Stop</Button>
          </>
        )}
      </div>
      {url && (
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-800">Your practice recording</p>
          <audio controls src={url} aria-label="Your practice recording" />
          <p className="text-xs text-slate-500">This stays on your device. It is not uploaded, saved or scored.</p>
        </div>
      )}
      {msg && <Alert kind="warning">{msg}</Alert>}
    </div>
  );
}

export default function MockTestPage() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [round, setRound] = useState(0); // a new number fetches a new random set
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [useCam, setUseCam] = useState(false);
  const [face, setFace] = useState<FaceState>({ status: "starting", boxes: [] });
  const cam = useCamera();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["mock-test", round], staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async () => (await api.get<MockTest>("/mock-test")).data,
  });
  const submit = useMutation({
    mutationFn: async () => (await api.post<MockScore>("/mock-test/score", { answers })).data,
    onSuccess: () => setPhase("result"),
  });

  // The camera is only on while it is wanted, and always released on leaving.
  useEffect(() => { if (useCam && phase !== "result") void cam.start(); else cam.stop(); }, [useCam, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { cam.stop(); if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const restart = () => { setAnswers({}); setStep(0); setPhase("intro"); setRound((n) => n + 1); submit.reset(); };

  if (isLoading) return <Spinner variant="page" />;
  if (error || !data) return <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card>;

  const nQ = data.questions.length;
  const total = nQ + data.sentences.length;
  const camPanel = useCam && phase !== "result" && (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
      <CameraPreview stream={cam.stream} className="h-[72px] w-24" onFaceState={setFace} />
      <div className="text-sm text-slate-600">
        {cam.status === "denied" ? "Camera blocked. Allow it in your browser, or practice without it." : cam.status === "unsupported" ? "This browser cannot use a camera." : cam.status === "on" && FACE_WARNINGS[face.status] ? <span className="text-amber-700" role="alert">{FACE_WARNINGS[face.status]}</span> : cam.status === "on" && face.status === "ok" ? <span className="text-emerald-700">Face detected.</span> : "Starting the camera…"}
        <p className="text-xs text-slate-500">Checked on your device. No picture or video is saved or sent.</p>
      </div>
    </div>
  );

  if (phase === "intro") {
    return (
      <>
        <PageHeader title="Mock test" description="A short practice run so the real test feels familiar. It is not part of your application." />
        <Card className="space-y-5 p-6">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>{data.questions.filter((q) => q.section === "mcq").length} multiple-choice and {data.questions.filter((q) => q.section === "aptitude").length} aptitude questions, then {data.sentences.length} Repeat the Sentence items.</li>
            <li>At the end you see your <strong>score only</strong>. Correct answers are not shown.</li>
            <li>Nothing is saved to your application and staff never see it. Your practice recordings stay on your device.</li>
            <li>There is no time limit. Take it as often as you like; each attempt has a fresh set of questions.</li>
          </ul>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 size-4 rounded border-slate-300" checked={useCam} disabled={!cameraSupported()} onChange={(e) => setUseCam(e.target.checked)} />
            <span>Practice with my camera on, to see the face box and warnings you will get in the real test. {!cameraSupported() && <em>(not available in this browser)</em>}</span>
          </label>
          {camPanel}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setPhase("run")}>Start mock test</Button>
            <Link to="/system-check" className="inline-flex items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Check my camera and microphone first</Link>
          </div>
        </Card>
      </>
    );
  }

  if (phase === "result" && submit.data) {
    const r = submit.data;
    const pct = r.total ? Math.round((r.score / r.total) * 100) : 0;
    return (
      <>
        <PageHeader title="Mock test finished" description="Here is how you did. This result is only for you." />
        <Card className="space-y-5 p-6">
          <div><p className="text-4xl font-semibold tabular-nums text-slate-900" data-testid="mock-score">{r.score} / {r.total}</p><p className="text-sm text-slate-600">{pct}% correct</p></div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {Object.entries(r.sections).map(([k, v]) => (
              <li key={k} className="rounded-xl border border-slate-200 p-4"><p className="text-sm text-slate-600">{k === "mcq" ? "Multiple choice" : "Aptitude"}</p><p className="text-xl font-semibold tabular-nums">{v.score} / {v.total}</p></li>
            ))}
          </ul>
          <Alert kind="info">Repeat the Sentence is practice only, so it has no score. In the real test your spoken answers are reviewed by a person.</Alert>
          <div className="flex flex-wrap gap-3">
            <Button onClick={restart}><RotateCcw className="size-4" /> Take another mock test</Button>
            <Link to="/my-tests" className="inline-flex items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Go to My Tests</Link>
          </div>
        </Card>
      </>
    );
  }

  const isQuestion = step < nQ;
  const q = isQuestion ? data.questions[step] : null;
  const last = step === total - 1;
  return (
    <>
      <PageHeader title="Mock test" description={`Practice ${step + 1} of ${total}. Not part of your application.`} />
      <div className="space-y-4">
        {camPanel}
        <Card className="space-y-5 p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{q ? (q.section === "mcq" ? "Multiple choice" : "Aptitude") : "Repeat the Sentence"}</p>
          {q ? (
            <fieldset>
              <legend className="mb-3 text-base font-medium text-slate-900">{q.text}</legend>
              <div className="space-y-2">
                {q.options.map((o, i) => (
                  <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${answers[q.id] === i ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:bg-slate-50"}`}>
                    <input type="radio" name={q.id} className="mt-0.5" checked={answers[q.id] === i} onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))} /> {o}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <SentencePractice key={step} sentence={data.sentences[step - nQ]} seconds={data.record_seconds} />
          )}
        </Card>
        {submit.error && <Alert kind="error">{errorMessage(submit.error)}</Alert>}
        <div className="flex justify-between">
          <Button variant="secondary" onClick={() => setStep((s) => s - 1)} disabled={step === 0}>Previous</Button>
          {last ? <Button onClick={() => submit.mutate()} loading={submit.isPending}>Finish and see my score</Button> : <Button onClick={() => setStep((s) => s + 1)}>Next</Button>}
        </div>
      </div>
    </>
  );
}
