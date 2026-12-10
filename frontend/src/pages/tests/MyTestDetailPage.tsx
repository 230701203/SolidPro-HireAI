import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/services/api";
import { Camera } from "lucide-react";
import { Alert, Badge, Button, Card, ErrorState, Field, Modal, PageHeader, Spinner, Textarea, TextInput } from "@/components/ui";
import { ScheduleStatusBadge, localToIso } from "@/components/ScheduleBadge";
import { useToast } from "@/components/Toast";
import CameraPreview from "@/components/CameraPreview";
import TestInstructions from "@/components/TestInstructions";
import { stopCamera, useCamera } from "@/proctoring/camera";
import { FACE_WARNINGS, type FaceState } from "@/proctoring/faceMonitor";
import { formatDateTime, humanize } from "@/utils/format";
import type { Invitation, TakeAttempt } from "@/types";

export const sessionKey = (attemptId: number) => `hireai-attempt-session-${attemptId}`;

export default function MyTestDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [consent, setConsent] = useState(false);
  const [resched, setResched] = useState(false);
  const [reason, setReason] = useState("");
  const [preferred, setPreferred] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const camera = useCamera();
  const [face, setFace] = useState<FaceState>({ status: "starting", boxes: [] });
  const started = useRef(false);
  // A camera turned on here carries into the test; leaving this page any other way switches it off again.
  useEffect(() => () => { if (!started.current) stopCamera(); }, []);

  const { data: t, isLoading, error, refetch } = useQuery({ queryKey: ["my-test", Number(id)], queryFn: async () => (await api.get<Invitation>(`/test-invitations/${id}`)).data });
  const set = (d: Invitation) => { qc.setQueryData(["my-test", Number(id)], d); void qc.invalidateQueries({ queryKey: ["my-tests"] }); };

  const accept = useMutation({ mutationFn: async () => (await api.post<Invitation>(`/test-invitations/${id}/accept`)).data, onSuccess: (d) => { set(d); toast.success("Invitation accepted."); }, onError: (e) => setErr(errorMessage(e)) });
  const request = useMutation({
    mutationFn: async () => (await api.post<Invitation>(`/test-invitations/${id}/reschedule`, { reason, preferred_start: preferred ? localToIso(preferred) : null })).data,
    onSuccess: (d) => { set(d); setResched(false); setReason(""); toast.success("Request sent to the recruitment team."); },
    onError: (e) => setErr(errorMessage(e)),
  });
  const respond = useMutation({
    mutationFn: async (v: { rid: number; accept: boolean }) => (await api.post<Invitation>(`/test-invitations/${id}/reschedule/${v.rid}/respond`, { accept: v.accept })).data,
    onSuccess: set, onError: (e) => setErr(errorMessage(e)),
  });
  const start = useMutation({
    mutationFn: async () => (await api.post<TakeAttempt>(`/test-invitations/${id}/start`, { consent, camera_ready: camera.status === "on" })).data,
    onSuccess: (a) => {
      started.current = true;
      try { sessionStorage.setItem(sessionKey(a.id), a.session_id ?? ""); } catch { /* private mode: the runner will ask to resume from here */ }
      navigate(`/take/${a.id}`);
    },
    onError: (e) => { setErr(errorMessage(e)); void refetch(); },
  });

  if (isLoading) return <Spinner variant="page" />;
  if (error || !t) return <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card>;
  const resuming = t.status === "in_progress";
  const faceWarning = camera.status === "on" ? FACE_WARNINGS[face.status] ?? null : null;
  // Starts only once one face is clearly in view. If the detector itself cannot run (unavailable), nobody is locked out.
  const faceReady = camera.status === "on" && (face.status === "ok" || face.status === "unavailable");
  const suggested = t.reschedules.filter((r) => r.status === "alternative_suggested");
  return (
    <>
      <PageHeader title={t.opening_title} description="Online assessment" actions={<Link to="/my-tests" className="text-sm text-brand-700 hover:underline">← My tests</Link>} />
      {err && <div className="mb-4"><Alert kind="error">{err}</Alert></div>}
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-center gap-3"><ScheduleStatusBadge status={t.status} /><span className="text-sm text-slate-600">{t.assessment_title}</span></div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">Test window</dt><dd>{formatDateTime(t.window_start)} to {formatDateTime(t.window_end)}</dd></div>
          <div><dt className="text-slate-500">Time allowed</dt><dd>{t.duration_minutes} minutes once you start. The timer cannot be paused.</dd></div>
          <div className="sm:col-span-2"><dt className="text-slate-500">Sections</dt><dd>{t.sections.map((s) => `${s.title} (${s.questions})`).join(" · ")}</dd></div>
          {t.instructions && <div className="sm:col-span-2"><dt className="text-slate-500">Note from the recruitment team</dt><dd className="whitespace-pre-wrap">{t.instructions}</dd></div>}
        </dl>
      </Card>

      {suggested.map((r) => (
        <Card key={r.id} className="mb-6 border-amber-300 p-5">
          <h2 className="text-sm font-semibold text-slate-900">A different time was suggested</h2>
          <p className="mt-1 text-sm text-slate-700">{formatDateTime(r.new_window_start)} to {formatDateTime(r.new_window_end)}{r.comment && <span className="block text-slate-500">“{r.comment}”</span>}</p>
          <div className="mt-3 flex gap-2"><Button loading={respond.isPending} onClick={() => respond.mutate({ rid: r.id, accept: true })}>Accept new time</Button><Button variant="secondary" disabled={respond.isPending} onClick={() => respond.mutate({ rid: r.id, accept: false })}>Decline</Button></div>
        </Card>
      ))}

      {t.has_repeat_sentence && (
        <Card className="mb-6 p-5">
          <h2 className="text-sm font-semibold text-slate-900">Before you start: the speaking section</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>You will hear sentences and repeat them aloud. Your voice is recorded and stored privately; only authorised recruiters can listen.</li>
            <li>You can hear each sentence {(t.rs_max_replays ?? 0) + 1} time(s) and record up to {t.rs_max_attempts ?? 1} time(s), for at most {t.rs_record_seconds ?? 20} seconds each.</li>
            <li>Allow microphone access when your browser asks. Use a quiet place and a stable connection. Speak naturally; accent is not penalised.</li>
            <li>Copy, cut, paste and the right-click menu are turned off during the test. If you leave the test tab or window, it is recorded and shown to the reviewers; the timer keeps running. These records and connection drops never fail or reject you automatically.</li>
          </ul>
        </Card>
      )}

      {(t.can_accept || t.can_start || resuming) && (
        <Card className="mb-6 p-5">
          <p className="mb-3 text-sm text-slate-600">Want to be sure your setup works? <Link to="/system-check" className="font-medium text-brand-700 hover:underline">Run the system check</Link> before you begin.</p>
          <TestInstructions questions={t.sections.reduce((n, x) => n + x.questions, 0)} minutes={t.duration_minutes} />
        </Card>
      )}

      <Card className="p-5">
        {t.can_accept && <div className="mb-4"><Button loading={accept.isPending} onClick={() => { setErr(null); accept.mutate(); }}>Accept invitation</Button></div>}
        {(t.can_start || resuming) && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">1. Agree to the instructions</h2>
              <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5 size-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>I have read and agree to the instructions above. I understand the test is timed, my answers{t.has_repeat_sentence ? " and spoken recordings" : ""} are stored for assessment, still pictures from my camera are taken during the test and shown to the reviewers, and my camera must stay on.</span>
              </label>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">2. Turn on your camera</h2>
              <div className="mt-2 flex flex-wrap items-center gap-4">
                <CameraPreview stream={camera.stream} className="h-[90px] w-[120px]" onFaceState={setFace} />
                <div className="space-y-2 text-sm">
                  {camera.status !== "on"
                    ? <Button variant="secondary" loading={camera.status === "requesting"} onClick={() => { setErr(null); void camera.start(); }}><Camera className="size-4" /> Turn on camera</Button>
                    : faceWarning
                      ? <Alert kind="warning"><span role="alert">{faceWarning} You cannot start the test until your face is clearly visible.</span></Alert>
                      : face.status === "starting"
                        ? <p className="text-slate-600" role="status">Checking that your face is visible…</p>
                        : <p className="font-medium text-emerald-700" role="status">Your camera is on and your face is visible. Keep it visible and your surroundings well lit during the test. This check runs on your device. Once the test starts, still pictures from your camera are saved for the reviewers (no video).</p>}
                  {camera.status === "denied" && <p className="text-red-700" role="alert">Camera access was blocked. Allow the camera in your browser's address bar, then try again.</p>}
                  {camera.status === "unsupported" && <p className="text-red-700" role="alert">This browser cannot use a camera. Please use a current version of Chrome, Edge or Safari.</p>}
                  {camera.status === "lost" && <p className="text-red-700" role="alert">Your camera was turned off or disconnected. Turn it on again to continue.</p>}
                </div>
              </div>
            </div>
            <div>
              <Button disabled={!consent || !faceReady} loading={start.isPending} onClick={() => { setErr(null); start.mutate(); }}>{resuming ? "Resume test" : "Start test"}</Button>
              {(!consent || !faceReady) && <p className="mt-2 text-xs text-slate-500">{!consent ? "Agree to the instructions" : camera.status !== "on" ? "Turn on your camera" : "Show your face to the camera"}{!consent && !faceReady ? (camera.status !== "on" ? " and turn on your camera" : " and show your face to the camera") : ""} to continue.</p>}
            </div>
          </div>
        )}
        {!t.can_start && !resuming && t.start_blocked_reason && t.status !== "invited" && <p className="text-sm text-slate-600">{t.start_blocked_reason}</p>}
        {t.can_request_reschedule && <div className="mt-4"><Button variant="secondary" onClick={() => { setErr(null); setResched(true); }}>Request a different time</Button></div>}
      </Card>

      {t.reschedules.length > 0 && (
        <Card className="mt-6 p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Your reschedule requests</h2>
          <ul className="space-y-2 text-sm">{t.reschedules.map((r) => <li key={r.id}><Badge tone={r.status === "pending" ? "amber" : "slate"}>{humanize(r.status)}</Badge> <span className="text-slate-700">{r.reason}</span>{r.comment && <span className="block text-xs text-slate-500">Response: {r.comment}</span>}</li>)}</ul>
        </Card>
      )}

      <Modal open={resched} onClose={() => setResched(false)} title="Request a different time"
        footer={<><Button variant="secondary" onClick={() => setResched(false)}>Cancel</Button><Button loading={request.isPending} disabled={reason.trim().length < 5} onClick={() => { setErr(null); request.mutate(); }}>Send request</Button></>}>
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Your current time stays in place until the team approves a change.</p>
          <Field label="Reason" htmlFor="rs-reason"><Textarea id="rs-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="Preferred start (optional)" htmlFor="rs-pref"><TextInput id="rs-pref" type="datetime-local" value={preferred} onChange={(e) => setPreferred(e.target.value)} /></Field>
        </div>
      </Modal>
    </>
  );
}
