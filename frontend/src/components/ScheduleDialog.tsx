import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage, fieldErrors } from "@/services/api";
import { Alert, Button, Field, Modal, Textarea, TextInput } from "@/components/ui";
import { localToIso } from "@/components/ScheduleBadge";
import { useToast } from "@/components/Toast";
import type { ScheduleDetail } from "@/types";

function pad(n: number) { return String(n).padStart(2, "0"); }
function localValue(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }

/** Create (or, with `existing`, edit, or with `redoOf`, redo a finished or missed test) a schedule. The invitation link is shown once after creation. */
export default function ScheduleDialog({ applicationId, existing, redoOf, durationMinutes, onClose, onDone }: {
  applicationId: number; existing?: ScheduleDetail; redoOf?: ScheduleDetail; durationMinutes: number; onClose: () => void; onDone?: (s: ScheduleDetail) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const soon = new Date(Date.now() + 60 * 60 * 1000);
  const [start, setStart] = useState(localValue(existing ? new Date(existing.window_start) : soon));
  const [end, setEnd] = useState(localValue(existing ? new Date(existing.window_end) : new Date(soon.getTime() + 24 * 60 * 60 * 1000)));
  const [instructions, setInstructions] = useState(existing?.instructions ?? "");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [link, setLink] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const problems: Record<string, string> = {};
  if (!start) problems.window_start = "Choose when the window opens";
  if (!end) problems.window_end = "Choose when the window closes";
  else if (start && end <= start) problems.window_end = "The window must close after it opens";
  if (redoOf && reason.trim().length < 5) problems.reason = "Give a short reason (at least 5 characters)";
  const shown = { ...(tried ? problems : {}), ...fields };

  const save = useMutation({
    mutationFn: async () => {
      const body = { window_start: localToIso(start), window_end: localToIso(end), instructions: instructions || null };
      if (redoOf) return (await api.post<ScheduleDetail>(`/schedules/${redoOf.id}/redo`, { ...body, reason: reason.trim() })).data;
      return (existing ? await api.patch<ScheduleDetail>(`/schedules/${existing.id}`, body) : await api.post<ScheduleDetail>("/schedules", { ...body, application_id: applicationId })).data;
    },
    onSuccess: (s) => {
      void qc.invalidateQueries({ queryKey: ["schedules"] });
      void qc.invalidateQueries({ queryKey: ["schedule"] });
      onDone?.(s);
      if (s.invite_link) setLink(s.invite_link);
      else onClose();
      toast.success(existing ? "Schedule updated." : redoOf ? "Redo invitation sent." : "Invitation sent.");
    },
    onError: (e) => { setErr(errorMessage(e)); setFields(fieldErrors(e)); },
  });

  if (link) {
    return (
      <Modal open onClose={onClose} title="Invitation sent" footer={<Button onClick={onClose}>Done</Button>}>
        <p className="text-sm text-slate-700">The applicant was emailed and notified in the app. This link is shown only now, copy it if you need to share it another way. It only works for the invited applicant when logged in.</p>
        <input readOnly aria-label="Invitation link" className="mt-3 w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs" value={link} onFocus={(e) => e.currentTarget.select()} />
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose} title={existing ? "Edit schedule" : redoOf ? "Redo test" : "Schedule online assessment"}
      footer={<><Button variant="secondary" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button loading={save.isPending} onClick={() => { setErr(null); setFields({}); setTried(true); if (Object.keys(problems).length === 0) save.mutate(); }}>{existing ? "Save and re-invite" : "Send invitation"}</Button></>}>
      <div className="space-y-4">
        {err && <Alert kind="error">{err}</Alert>}
        {redoOf && <Alert kind="info">The applicant gets a new invitation and a fresh attempt. The earlier attempt and its result are kept on record and are not changed.</Alert>}
        {redoOf && <Field required label="Reason for the redo" htmlFor="sch-reason" error={shown.reason} hint="Shown to your team only, e.g. the test crashed or the candidate had a technical problem."><Textarea id="sch-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        <p className="text-sm text-slate-600">The applicant can start any time inside this window and then has {existing?.duration_minutes ?? durationMinutes} minutes. Times use your device's timezone.</p>
        <Field required label="Window opens" htmlFor="sch-start" error={shown.window_start}><TextInput id="sch-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field required label="Window closes" htmlFor="sch-end" error={shown.window_end}><TextInput id="sch-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        <Field label="Instructions for the applicant (optional)" htmlFor="sch-ins"><Textarea id="sch-ins" rows={3} maxLength={3000} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
