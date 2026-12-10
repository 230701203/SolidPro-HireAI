import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { Alert, Badge, Button, Card, Field, Modal, Pagination, Select, Spinner, TextInput, useDebounced } from "@/components/ui";
import NumberField from "@/components/NumberField";
import { AssessmentStatusBadge } from "@/pages/assessments/AssessmentsPage";
import { useAuth } from "@/contexts/AuthContext";
import type { AssessmentDetail, AssessmentListItem, BankPick, Difficulty, Page } from "@/types";

type SourceMode = "bank" | "resume" | "hybrid";
const SOURCES: { value: SourceMode; title: string; text: string }[] = [
  { value: "bank", title: "Use the question bank", text: "Reuse questions saved from earlier approved assessments. Nothing is generated for the technical section." },
  { value: "resume", title: "Generate from the resume and job", text: "The AI writes new technical questions from this candidate's resume and the job requirements." },
  { value: "hybrid", title: "Hybrid", text: "Take some technical questions from the bank and generate the rest from the resume." },
];

function GenerateDialog({ applicationId, onClose }: { applicationId: number; onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1 source, 2 choose bank questions (bank and hybrid only), 3 settings
  const [mode, setMode] = useState<SourceMode>("resume");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [duration, setDuration] = useState(45);
  const [counts, setCounts] = useState({ mcq_count: 10, aptitude_count: 6, rs_count: 5, writing_count: 1 });
  const [picked, setPicked] = useState<BankPick[]>([]); // chosen by hand, in the order chosen
  const [search, setSearch] = useState("");
  const [pickPage, setPickPage] = useState(1);
  const debounced = useDebounced(search.trim());
  const [err, setErr] = useState<string | null>(null);
  const avail = useQuery({
    queryKey: ["bank-availability", applicationId],
    queryFn: async () => (await api.get<{ matching_questions: number; skills: string[] }>("/assessments/bank-availability", { params: { application_id: applicationId } })).data,
  });
  const available = avail.data?.matching_questions;
  const manual = mode !== "resume";
  const pickLimit = mode === "hybrid" ? 39 : 40; // hybrid always leaves at least one place to generate
  const pool = useQuery({
    queryKey: ["bank-pick", applicationId, debounced, pickPage], enabled: step === 2,
    queryFn: async () => (await api.get<Page<BankPick>>("/assessments/bank-questions", { params: { application_id: applicationId, search: debounced || undefined, page: pickPage, page_size: 8 } })).data,
  });
  const total = mode === "hybrid" ? Math.max(counts.mcq_count, picked.length + 1) : mode === "bank" ? picked.length : counts.mcq_count;
  const toGenerate = mode === "hybrid" ? total - picked.length : mode === "resume" ? total : 0;
  const toggle = (q: BankPick) => setPicked((cur) => (cur.some((x) => x.id === q.id) ? cur.filter((x) => x.id !== q.id) : cur.length < pickLimit ? [...cur, q] : cur));
  const run = useMutation({
    mutationFn: async () => (await api.post<AssessmentDetail>("/assessments", {
      application_id: applicationId, difficulty, duration_minutes: duration,
      config: { ...counts, mcq_count: total, question_source: mode, mcq_bank_count: mode === "hybrid" ? picked.length : 0, mcq_question_ids: manual ? picked.map((q) => q.id) : [] },
    })).data,
    onSuccess: (d) => { void qc.invalidateQueries({ queryKey: ["assessments"] }); navigate(`/assessments/${d.id}`); },
    onError: (e) => setErr(errorMessage(e)),
  });
  const setCount = (k: keyof typeof counts) => (v: number) => setCounts((c) => ({ ...c, [k]: v }));
  return (
    <Modal open onClose={onClose} title={step === 1 ? "Generate assessment: question source" : step === 2 ? "Generate assessment: choose questions" : "Generate assessment: settings"}
      footer={step === 1
        ? <><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => setStep(manual ? 2 : 3)}>Next</Button></>
        : step === 2
          ? <><Button variant="secondary" onClick={() => setStep(1)}>Back</Button><Button onClick={() => setStep(3)} disabled={picked.length === 0}>Next</Button></>
          : <><Button variant="secondary" onClick={() => setStep(manual ? 2 : 1)} disabled={run.isPending}>Back</Button><Button loading={run.isPending} onClick={() => { setErr(null); run.mutate(); }}>Generate draft</Button></>}>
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
        ) : step === 2 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              {mode === "bank"
                ? "Search the question bank and tick the technical questions you want. The assessment will contain exactly these."
                : "Search the question bank and tick the questions to reuse first. In the next step you set the total, and only the places that are left are generated."}
            </p>
            <TextInput aria-label="Search questions" placeholder="Search by question, topic or skill" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPickPage(1); }} />
            {pool.isLoading ? <Spinner /> : pool.data && pool.data.items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">{debounced ? "No questions match your search." : "The bank has no technical questions for this role yet."}</p>
            ) : (
              <ul className="space-y-2" aria-label="Bank questions">
                {pool.data?.items.map((q) => {
                  const on = picked.some((x) => x.id === q.id);
                  const full = !on && picked.length >= pickLimit;
                  return (
                    <li key={q.id}>
                      <label className={`flex gap-3 rounded-lg border p-3 ${on ? "border-brand-600 bg-brand-50" : "border-slate-200"} ${full ? "opacity-50" : "cursor-pointer"}`}>
                        <input type="checkbox" className="mt-1" checked={on} disabled={full} onChange={() => toggle(q)} aria-label={`Select: ${q.text}`} />
                        <span className="min-w-0">
                          <span className="block text-sm text-slate-900">{q.text}</span>
                          <span className="mt-1 flex flex-wrap gap-1">
                            <Badge tone="slate">{q.topic}</Badge>{q.skill && <Badge tone="blue">{q.skill}</Badge>}<Badge tone="slate">{q.difficulty}</Badge>{q.relevant && <Badge tone="green">Matches this role</Badge>}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {pool.data && pool.data.pages > 1 && <Pagination page={pickPage} pages={pool.data.pages} total={pool.data.total} pageSize={8} onPage={setPickPage} />}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm" role="status">
              <span><strong>{picked.length}</strong> selected{picked.length >= pickLimit ? ` (the most you can pick${mode === "hybrid" ? " in hybrid mode" : ""})` : ""}</span>
              {picked.length > 0 && <button type="button" className="text-brand-700 hover:underline" onClick={() => setPicked([])}>Clear selection</button>}
            </div>
            {picked.length === 0 && <Alert kind="warning">Select at least 1 question to continue.</Alert>}
          </div>
        ) : (
          <>
            <Alert kind="info">Question source: <strong>{SOURCES.find((o) => o.value === mode)?.title}</strong>. This creates a draft with three sections. Nothing is visible to the applicant until you review and approve it. Approved generated questions are saved to the question bank.</Alert>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Difficulty" htmlFor="g-diff"><Select id="g-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></Select></Field>
              <NumberField id="g-dur" label="Duration (minutes)" value={duration} onChange={setDuration} min={10} max={240} unit={["minute", "minutes"]} />
              {mode === "bank"
                ? <div className="sm:col-span-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">Technical (MCQ) questions: <strong>{picked.length}</strong> hand-picked from the bank. To change them, go back.</div>
                : <NumberField id="g-mcq" label={mode === "hybrid" ? "Total technical (MCQ) questions" : "MCQ questions"} value={total} onChange={setCount("mcq_count")} min={mode === "hybrid" ? picked.length + 1 : 1} max={40} unit={["question", "questions"]} />}
              {mode === "hybrid" && <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700" role="status"><strong>{picked.length}</strong> picked from the bank first, then <strong>{toGenerate}</strong> generated from the resume to fill the remaining {toGenerate === 1 ? "place" : "places"}.</div>}
              <NumberField id="g-apt" label="Aptitude questions" value={counts.aptitude_count} onChange={setCount("aptitude_count")} min={1} max={30} unit={["question", "questions"]} />
              <NumberField id="g-rs" label="Repeat the Sentence items" value={counts.rs_count} onChange={setCount("rs_count")} min={1} max={15} unit={["item", "items"]} />
              <NumberField id="g-wr" label="Writing tasks (essay or email, 50 to 100 words)" value={counts.writing_count} onChange={setCount("writing_count")} min={0} max={3} unit={["task", "tasks"]} />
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
