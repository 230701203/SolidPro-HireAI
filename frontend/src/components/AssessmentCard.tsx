import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { Alert, Button, Card, Field, Modal, Select, TextInput } from "@/components/ui";
import { AssessmentStatusBadge } from "@/pages/assessments/AssessmentsPage";
import { useAuth } from "@/contexts/AuthContext";
import type { AssessmentDetail, AssessmentListItem, Difficulty, Page } from "@/types";

type SourceMode = "bank" | "resume" | "hybrid";
const SOURCES: { value: SourceMode; title: string; text: string }[] = [
  { value: "bank", title: "Use the question bank", text: "Reuse questions saved from earlier approved assessments. Nothing is generated for the technical section." },
  { value: "resume", title: "Generate from the resume and job", text: "The AI writes new technical questions from this candidate's resume and the job requirements." },
  { value: "hybrid", title: "Hybrid", text: "Take some technical questions from the bank and generate the rest from the resume." },
];

function GenerateDialog({ applicationId, onClose }: { applicationId: number; onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<SourceMode>("resume");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [duration, setDuration] = useState(45);
  const [counts, setCounts] = useState({ mcq_count: 10, aptitude_count: 6, rs_count: 5 });
  const [bankCount, setBankCount] = useState(5);
  const [err, setErr] = useState<string | null>(null);
  const avail = useQuery({
    queryKey: ["bank-availability", applicationId],
    queryFn: async () => (await api.get<{ matching_questions: number; skills: string[] }>("/assessments/bank-availability", { params: { application_id: applicationId } })).data,
  });
  const available = avail.data?.matching_questions;
  const hybridBank = Math.max(1, Math.min(bankCount, counts.mcq_count - 1));
  const run = useMutation({
    mutationFn: async () => (await api.post<AssessmentDetail>("/assessments", {
      application_id: applicationId, difficulty, duration_minutes: duration,
      config: { ...counts, question_source: mode, mcq_bank_count: mode === "hybrid" ? hybridBank : 0 },
    })).data,
    onSuccess: (d) => { void qc.invalidateQueries({ queryKey: ["assessments"] }); navigate(`/assessments/${d.id}`); },
    onError: (e) => setErr(errorMessage(e)),
  });
  const num = (k: keyof typeof counts, max: number, min = 1) => (e: React.ChangeEvent<HTMLInputElement>) => setCounts((c) => ({ ...c, [k]: Math.max(min, Math.min(max, Number(e.target.value) || min)) }));
  const minMcq = mode === "hybrid" ? 2 : 1;
  const bankShort = available !== undefined && (mode === "bank" ? available < counts.mcq_count : mode === "hybrid" ? available < hybridBank : false);
  return (
    <Modal open onClose={onClose} title={step === 1 ? "Generate assessment: question source" : "Generate assessment: settings"}
      footer={step === 1
        ? <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => setStep(2)}>Next</Button></>
        : <><Button variant="secondary" onClick={() => setStep(1)} disabled={run.isPending}>Back</Button><Button loading={run.isPending} onClick={() => { setErr(null); run.mutate(); }}>Generate draft</Button></>}>
      <div className="space-y-4">
        {err && <Alert kind="error">{err}</Alert>}
        {step === 1 ? (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm text-slate-600">Where should the technical (MCQ) questions come from? Aptitude questions always come from the bank, and Repeat the Sentence items are always generated.</legend>
            {SOURCES.map((o) => (
              <label key={o.value} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${mode === o.value ? "border-brand-600 bg-brand-50" : "border-slate-200"}`}>
                <input type="radio" name="question-source" className="mt-1" checked={mode === o.value} onChange={() => setMode(o.value)} />
                <span><span className="block text-sm font-medium text-slate-900">{o.title}</span><span className="block text-xs text-slate-600">{o.text}</span></span>
              </label>
            ))}
            {mode !== "resume" && available !== undefined && (
              <p className="text-xs text-slate-600">{available} bank question{available === 1 ? "" : "s"} currently match this role{avail.data && avail.data.skills.length > 0 ? ` (${avail.data.skills.slice(0, 6).join(", ")})` : ""}.</p>
            )}
          </fieldset>
        ) : (
          <>
            <Alert kind="info">Question source: <strong>{SOURCES.find((o) => o.value === mode)?.title}</strong>. This creates a draft with three sections. Nothing is visible to the applicant until you review and approve it. Approved generated questions are saved to the question bank.</Alert>
            {bankShort && <Alert kind="warning">{available === 0 ? "The bank has no matching questions yet." : `The bank only has ${available} matching question${available === 1 ? "" : "s"}.`} {mode === "bank" ? "The MCQ section will have fewer questions than requested; you can add more manually." : "The generator will fill the rest."}</Alert>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Difficulty" htmlFor="g-diff"><Select id="g-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></Select></Field>
              <Field label="Duration (minutes)" htmlFor="g-dur"><TextInput id="g-dur" type="number" min={10} max={240} value={duration} onChange={(e) => setDuration(Math.max(10, Math.min(240, Number(e.target.value) || 10)))} /></Field>
              <Field label="MCQ questions" htmlFor="g-mcq"><TextInput id="g-mcq" type="number" min={minMcq} max={40} value={counts.mcq_count} onChange={num("mcq_count", 40, minMcq)} /></Field>
              {mode === "hybrid" && <Field label="of which from the bank" htmlFor="g-bank"><TextInput id="g-bank" type="number" min={1} max={counts.mcq_count - 1} value={hybridBank} onChange={(e) => setBankCount(Number(e.target.value) || 1)} /></Field>}
              <Field label="Aptitude questions" htmlFor="g-apt"><TextInput id="g-apt" type="number" min={1} max={30} value={counts.aptitude_count} onChange={num("aptitude_count", 30)} /></Field>
              <Field label="Repeat the Sentence items" htmlFor="g-rs"><TextInput id="g-rs" type="number" min={1} max={15} value={counts.rs_count} onChange={num("rs_count", 15)} /></Field>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Shown on an application that was approved for assessment, to staff who may generate or review assessments. */
export default function AssessmentCard({ applicationId }: { applicationId: number }) {
  const { hasPermission } = useAuth();
  const canGenerate = hasPermission("generate_assessments");
  const canSee = canGenerate || hasPermission("approve_assessments");
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["assessments", "for-application", applicationId], enabled: canSee,
    queryFn: async () => (await api.get<Page<AssessmentListItem>>("/assessments", { params: { application_id: applicationId, page_size: 1 } })).data,
  });
  if (!canSee || isLoading) return null;
  const existing = data?.items[0];
  return (
    <Card className="p-5">
      <h2 className="mb-2 flex items-center gap-2 font-semibold text-slate-900"><ClipboardCheck className="size-4 text-brand-600" aria-hidden /> Assessment</h2>
      {existing ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <AssessmentStatusBadge status={existing.status} version={existing.latest_version} />
          <span className="text-slate-600">{existing.question_count} questions · {existing.total_marks} marks</span>
          <Link to={`/assessments/${existing.id}`} className="font-medium text-brand-700 hover:underline">Open assessment</Link>
        </div>
      ) : canGenerate ? (
        <>
          <p className="mb-3 text-sm text-slate-600">This applicant was approved for assessment. Generate a draft, then review and approve it before anything is scheduled.</p>
          <Button onClick={() => setOpen(true)}>Generate assessment</Button>
        </>
      ) : <p className="text-sm text-slate-500">No assessment has been generated yet.</p>}
      {open && <GenerateDialog applicationId={applicationId} onClose={() => setOpen(false)} />}
    </Card>
  );
}
