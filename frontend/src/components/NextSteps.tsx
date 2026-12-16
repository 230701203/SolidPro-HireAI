import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Compass, RotateCcw } from "lucide-react";
import { api } from "@/services/api";
import { Button, Card } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import type { ApplicationDetail, AssessmentListItem, Page, ScheduleListItem, WatchersData } from "@/types";

export interface StepContext {
  status: string;
  canReview: boolean;
  isAdmin: boolean;
  perms: { generate: boolean; approveAssessment: boolean; schedule: boolean; review: boolean };
  watchers: number | null; // null = not known / not allowed to see
  assessment: { id: number; status: string } | null | undefined; // undefined = not loaded or no access
  schedule: { id: number; status: string } | null | undefined;
}
export interface Step {
  id: string; title: string; text: string; done: boolean;
  action?: { label: string; to?: string; run?: "start" | "decide" | "scroll-monitoring" | "scroll-assessment" };
}

const AFTER_DECISION = ["approved", "shortlisted", "selected"];
const ENDED = ["rejected", "withdrawn", "selected"];

/** The ordered list of things a reviewer may still need to do for this application, from what the system already knows. */
export function buildSteps(c: StepContext): Step[] {
  if (["rejected", "withdrawn"].includes(c.status)) return [];
  const steps: Step[] = [];
  if (c.isAdmin) steps.push({
    id: "team", title: "Choose who monitors this applicant", done: (c.watchers ?? 0) > 0,
    text: "Tick the admins and employees who follow this applicant and who should be notified. Skip it if the usual people are fine.",
    action: { label: "Choose monitoring team", run: "scroll-monitoring" },
  });
  if (c.canReview) {
    steps.push({ id: "start", title: "Start the review", done: c.status !== "submitted", text: "Mark the application as under review so everyone can see someone is on it.", action: { label: "Start review", run: "start" } });
    steps.push({
      id: "read", title: "Read the profile, resume and AI analysis", done: c.status !== "submitted" && c.status !== "under_review" && c.status !== "info_requested",
      text: "Go through the details below. The AI analysis is a help, not a decision. Skip it if you already know this applicant.",
    });
    steps.push({
      id: "decide", title: c.status === "info_requested" ? "Waiting for the applicant's reply" : "Approve, ask for more information, or reject",
      done: AFTER_DECISION.includes(c.status),
      text: c.status === "info_requested" ? "The applicant has been asked for more information. You will be notified when they reply; then decide." : "Approving sends the applicant on to the online test. You can also ask for more information first.",
      action: c.status === "info_requested" ? undefined : { label: "Decide now", run: "decide" },
    });
  }
  const approved = AFTER_DECISION.includes(c.status);
  if (approved && c.perms.generate) steps.push({
    id: "assessment", title: "Create the assessment", done: !!c.assessment,
    text: "Generate a draft test from the question bank or this applicant's resume.", action: { label: "Create assessment", run: "scroll-assessment" },
  });
  if (approved && (c.perms.generate || c.perms.approveAssessment)) steps.push({
    id: "approve-assessment", title: "Review and approve the assessment", done: c.assessment?.status === "approved",
    text: "Check the questions, edit anything you want, then approve it. Nothing can be scheduled before that.",
    action: c.assessment ? { label: "Open assessment", to: `/assessments/${c.assessment.id}` } : undefined,
  });
  if (approved && c.perms.schedule) steps.push({
    id: "schedule", title: "Schedule the online test", done: !!c.schedule,
    text: "Pick the window in which the applicant can take the test. They are invited by email.",
    action: c.assessment ? { label: "Schedule test", to: `/assessments/${c.assessment.id}` } : undefined,
  });
  if (approved && c.perms.review && (c.schedule || c.status !== "approved")) steps.push({
    id: "results", title: c.schedule?.status === "completed" ? "Review the test result" : "Wait for the test, then review the result",
    done: ["shortlisted", "selected"].includes(c.status),
    text: c.schedule?.status === "completed" ? "The test is finished. Check the evaluation and shortlist or reject." : "Nothing to do until the applicant has taken the test.",
    action: c.schedule ? { label: c.schedule.status === "completed" ? "Open result" : "Open schedule", to: `/schedules/${c.schedule.id}` } : { label: "Test Evaluation queue", to: "/evaluation" },
  });
  if (approved && c.perms.review && c.status !== "approved") steps.push({
    id: "final", title: "Record the final decision", done: c.status === "selected",
    text: "Select the applicant, or reject them, from the result page.",
    action: c.schedule ? { label: "Open result", to: `/schedules/${c.schedule.id}` } : undefined,
  });
  return steps;
}

const key = (id: number) => `next-steps:${id}`;
function load(id: number): { skipped: string[]; hidden: boolean } {
  try { const v = JSON.parse(localStorage.getItem(key(id)) ?? "{}"); return { skipped: Array.isArray(v.skipped) ? v.skipped : [], hidden: !!v.hidden }; } catch { return { skipped: [], hidden: false }; }
}

/** A short guide on an application page: what has been done, what to do next, and a way to skip steps that are not needed. */
export default function NextSteps({ application: a, onStart, onDecide }: { application: ApplicationDetail; onStart: () => void; onDecide: () => void }) {
  const { user, hasPermission } = useAuth();
  const isAdmin = user?.role === "admin";
  const perms = { generate: hasPermission("generate_assessments"), approveAssessment: hasPermission("approve_assessments"), schedule: hasPermission("schedule_tests"), review: hasPermission("review_results") };
  const [state, setState] = useState(() => load(a.id));
  const save = (n: { skipped: string[]; hidden: boolean }) => { setState(n); try { localStorage.setItem(key(a.id), JSON.stringify(n)); } catch { /* optional */ } };
  const approved = AFTER_DECISION.includes(a.status);

  const watchers = useQuery({ enabled: isAdmin, queryKey: ["watchers", a.candidate_id], queryFn: async () => (await api.get<WatchersData>(`/applicants/${a.candidate_id}/watchers`)).data });
  const asmt = useQuery({
    enabled: approved && (perms.generate || perms.approveAssessment), queryKey: ["assessments", "for-application", a.id],
    queryFn: async () => (await api.get<Page<AssessmentListItem>>("/assessments", { params: { application_id: a.id, page_size: 1 } })).data,
  });
  const sched = useQuery({
    enabled: approved && perms.schedule, queryKey: ["schedules", "for-application", a.id],
    queryFn: async () => (await api.get<Page<ScheduleListItem>>("/schedules", { params: { application_id: a.id, page_size: 1 } })).data,
  });

  const steps = buildSteps({
    status: a.status, canReview: a.can_review, isAdmin, perms,
    watchers: watchers.data ? watchers.data.watchers.length : null,
    assessment: asmt.data ? (asmt.data.items[0] ? { id: asmt.data.items[0].id, status: asmt.data.items[0].status } : null) : undefined,
    schedule: sched.data ? (sched.data.items[0] ? { id: sched.data.items[0].id, status: sched.data.items[0].status } : null) : undefined,
  });
  if (!a.can_review && !isAdmin) return null;
  if (steps.length === 0) return null;

  const isSkipped = (id: string) => state.skipped.includes(id);
  const open = steps.filter((s) => !s.done && !isSkipped(s.id));
  const current = open[0];
  const doneCount = steps.filter((s) => s.done).length;

  if (state.hidden) {
    return <div className="mb-4"><Button size="sm" variant="ghost" onClick={() => save({ ...state, hidden: false })}><Compass className="size-4" /> Show next steps</Button></div>;
  }

  const run = (r?: NonNullable<Step["action"]>["run"]) => {
    if (r === "start") onStart();
    else if (r === "decide") onDecide();
    else if (r) document.getElementById(r === "scroll-monitoring" ? "monitoring-team" : "assessment-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <Card className="mb-4 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Compass className="size-4 text-brand-600" aria-hidden /> What to do next</h2>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span>{doneCount} of {steps.length} done</span>
          <button type="button" className="hover:underline" onClick={() => save({ ...state, hidden: true })}>Hide</button>
        </div>
      </div>
      {!current ? (
        <p className="mb-3 text-sm text-slate-700">{ENDED.includes(a.status) ? "All steps are done for this application." : "Nothing is waiting on you right now. Skipped steps are listed below if you want to come back to them."}</p>
      ) : (
        <div className="mb-3 rounded-lg border border-brand-200 bg-brand-50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-brand-700">Next step</p>
          <p className="mt-1 font-medium text-slate-900">{current.title}</p>
          <p className="mt-1 text-sm text-slate-600">{current.text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {current.action && (current.action.to
              ? <Link to={current.action.to} className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">{current.action.label} <ChevronRight className="size-4" aria-hidden /></Link>
              : <Button size="sm" onClick={() => run(current.action?.run)}>{current.action.label}</Button>)}
            <Button size="sm" variant="ghost" onClick={() => save({ ...state, skipped: [...state.skipped, current.id] })}>Skip this step</Button>
          </div>
        </div>
      )}
      <ol className="space-y-1 text-sm">
        {steps.map((s) => {
          const skipped = !s.done && isSkipped(s.id);
          return (
            <li key={s.id} className="flex items-center gap-2">
              <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs ${s.done ? "bg-emerald-100 text-emerald-700" : skipped ? "bg-slate-100 text-slate-400" : s.id === current?.id ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"}`} aria-hidden>
                {s.done ? <Check className="size-3" /> : steps.indexOf(s) + 1}
              </span>
              <span className={s.done ? "text-slate-500 line-through" : skipped ? "text-slate-400" : "text-slate-800"}>{s.title}</span>
              {s.done && <span className="sr-only">(done)</span>}
              {skipped && <><span className="text-xs text-slate-400">skipped</span><button type="button" className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline" onClick={() => save({ ...state, skipped: state.skipped.filter((x) => x !== s.id) })}><RotateCcw className="size-3" aria-hidden /> Restore</button></>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
