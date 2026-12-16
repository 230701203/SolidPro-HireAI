import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Compass } from "lucide-react";
import { api } from "@/services/api";
import { Button, Card } from "@/components/ui";
import { formatDateTime } from "@/utils/format";
import type { ApplicationDetail, Invitation } from "@/types";

export interface AStep { id: string; title: string; text: string; done: boolean; wait?: boolean; action?: { label: string; to?: string; scroll?: string } }

/** What an applicant has done and what is expected of them next, from the application status and their test invitation. */
export function buildApplicantSteps(status: string, inv: Invitation | null | undefined): AStep[] {
  if (["rejected", "withdrawn"].includes(status)) return [];
  const reviewed = !["submitted", "under_review", "info_requested"].includes(status);
  const tested = inv?.status === "completed";
  const steps: AStep[] = [
    { id: "applied", title: "Apply", text: "Your application and resume were received.", done: true },
    status === "info_requested"
      ? { id: "info", title: "Answer the team's question", text: "The recruitment team asked for more information. Reply below so they can continue.", done: false, action: { label: "Reply now", scroll: "respond" } }
      : { id: "review", title: "Wait while the team reviews", text: "Nothing to do now. You will get a notification and an email when there is news.", done: reviewed, wait: true },
  ];
  steps.push(reviewed
    ? { id: "invite", title: "Get your test invitation", text: inv ? "Your online test invitation has arrived." : "You were approved. The team will schedule your online test soon. You will be notified, so check your email and notifications.", done: !!inv, wait: !inv }
    : { id: "invite", title: "Get your test invitation", text: "If you are approved, you will receive an invitation to an online test.", done: false, wait: true });
  if (inv && !["cancelled", "expired"].includes(inv.status)) {
    steps.push({
      id: "accept", title: "Accept the invitation", done: inv.status !== "invited",
      text: `Confirm that you will take the test between ${formatDateTime(inv.window_start)} and ${formatDateTime(inv.window_end)}. If the time does not suit you, you can ask for another slot.`,
      action: { label: "Open invitation", to: `/my-tests/${inv.id}` },
    });
    steps.push({
      id: "take", title: "Take the online test", done: !!tested,
      text: `It takes ${inv.duration_minutes} minutes. Use a laptop with Chrome or Edge, and allow the camera and microphone. Stay on the test page until you submit.`,
      action: { label: inv.can_start ? "Start the test" : "See test details", to: `/my-tests/${inv.id}` },
    });
  } else if (inv) {
    steps.push({ id: "invite-problem", title: inv.status === "expired" ? "Your test window has passed" : "Your test was cancelled", text: "Please contact the recruitment team about a new slot. You will be notified if one is arranged.", done: false, wait: true });
  }
  if (inv && !["cancelled", "expired"].includes(inv.status)) steps.push({
    id: "result", title: "Wait for the result", text: "The team reviews your test. Shortlisted applicants are contacted for the next stage.", done: ["shortlisted", "selected"].includes(status), wait: true,
  });
  if (status === "selected") steps.push({ id: "selected", title: "You are selected", text: "Congratulations! The team will contact you with the next details.", done: true });
  return steps;
}

const key = (id: number) => `applicant-next-steps:${id}`;
const loadHidden = (id: number) => { try { return localStorage.getItem(key(id)) === "hidden"; } catch { return false; } };

/** The applicant's own "what happens next" guide on an application. */
export default function ApplicantNextSteps({ application: a }: { application: ApplicationDetail }) {
  const [hidden, setHidden] = useState(() => loadHidden(a.id));
  const setH = (v: boolean) => { setHidden(v); try { v ? localStorage.setItem(key(a.id), "hidden") : localStorage.removeItem(key(a.id)); } catch { /* optional */ } };
  const reviewed = !["submitted", "under_review", "info_requested"].includes(a.status);
  const invites = useQuery({
    enabled: reviewed && !["rejected", "withdrawn"].includes(a.status), queryKey: ["test-invitations"],
    queryFn: async () => (await api.get<Invitation[]>("/test-invitations")).data,
  });
  const mine = (invites.data ?? []).filter((i) => i.application_id === a.id);
  const inv = invites.data ? (mine.find((i) => ["invited", "accepted", "in_progress"].includes(i.status)) ?? mine[0] ?? null) : reviewed ? undefined : null;
  const steps = buildApplicantSteps(a.status, inv);
  if (steps.length === 0 || (reviewed && inv === undefined)) return null;
  if (hidden) return <div className="mb-4"><Button size="sm" variant="ghost" onClick={() => setH(false)}><Compass className="size-4" /> Show what happens next</Button></div>;

  const current = steps.find((s) => !s.done);
  return (
    <Card className="mb-4 p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Compass className="size-4 text-brand-600" aria-hidden /> What happens next</h2>
        <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setH(true)}>Hide</button>
      </div>
      {current && (
        <div className="mb-3 rounded-lg border border-brand-200 bg-brand-50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-brand-700">{current.wait ? "Right now" : "Your next step"}</p>
          <p className="mt-1 font-medium text-slate-900">{current.title}</p>
          <p className="mt-1 text-sm text-slate-600">{current.text}</p>
          {current.action && (
            <div className="mt-3">
              {current.action.to
                ? <Link to={current.action.to} className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">{current.action.label} <ChevronRight className="size-4" aria-hidden /></Link>
                : <Button size="sm" onClick={() => document.getElementById(current.action?.scroll ?? "")?.scrollIntoView({ behavior: "smooth", block: "center" })}>{current.action.label}</Button>}
            </div>
          )}
        </div>
      )}
      <ol className="space-y-1 text-sm">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs ${s.done ? "bg-emerald-100 text-emerald-700" : s === current ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"}`} aria-hidden>{s.done ? <Check className="size-3" /> : i + 1}</span>
            <span className={s.done ? "text-slate-500 line-through" : "text-slate-800"}>{s.title}</span>
            {s.done && <span className="sr-only">(done)</span>}
          </li>
        ))}
      </ol>
    </Card>
  );
}
