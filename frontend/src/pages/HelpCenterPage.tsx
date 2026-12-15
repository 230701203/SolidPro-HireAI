import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LifeBuoy, MessageSquareText, Star } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api, errorMessage } from "@/services/api";
import { Alert, Badge, Button, Card, EmptyState, Field, PageHeader, Pagination, Select, Spinner, Textarea, TextInput } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { useUrlState } from "@/hooks/useUrlState";
import { formatDateTime } from "@/utils/format";
import type { Page, Ticket, TicketAdmin, TicketKind, TicketStatus } from "@/types";

const KINDS: { value: TicketKind; label: string; hint: string }[] = [
  { value: "problem", label: "Report a problem", hint: "Something is not working or looks wrong." },
  { value: "feedback", label: "Give feedback", hint: "Tell us what works well or what is frustrating." },
  { value: "suggestion", label: "Suggest an idea", hint: "Something that would make the application better." },
];
const KIND_LABEL: Record<string, string> = { problem: "Problem", feedback: "Feedback", suggestion: "Suggestion", assessment: "Assessment rating" };
const STATUS_TONE: Record<string, "amber" | "blue" | "green"> = { open: "amber", in_progress: "blue", resolved: "green" };
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved" };

interface Faq { q: string; a: string; roles?: string[] }
const FAQ: Faq[] = [
  { q: "My camera or microphone does not work in the test", a: "Open My Tests > System Check before the test. Allow camera and microphone access in the address bar (the lock or camera icon), close other apps that use them (Zoom, Teams), then reload the System Check. Use a current Chrome, Edge or Safari.", roles: ["applicant"] },
  { q: "The test will not let me start", a: "You need to accept the invitation, tick the instructions box and show your face clearly to the camera. Good lighting helps. The test can only be started inside its time window.", roles: ["applicant"] },
  { q: "Can I change the time of my test?", a: "Yes, until you start it: open the test in My Tests and choose Request a different time. The recruitment team will approve it, suggest another time or decline.", roles: ["applicant"] },
  { q: "What happens if I reload the page or leave during a test?", a: "The timer keeps running and the reviewers can see that you left or reloaded. Stay on the page until you submit. If your connection drops, keep the page open; your answers are saved as you go.", roles: ["applicant"] },
  { q: "Where do I see my result?", a: "Under My Results, once the recruitment team has reviewed and released it. You will get a notification.", roles: ["applicant"] },
  { q: "I cannot hear a recording an applicant made", a: "New recordings are saved as WAV files that play in every browser. If an older one fails, the player tells you why and offers a download. Ask the applicant to re-record if the file is damaged.", roles: ["admin", "employee"] },
  { q: "How do I move or reschedule an applicant's test?", a: "Open the test in Test Schedules. Pending reschedule requests appear there: approve with a new window, suggest another time, or decline.", roles: ["admin", "employee"] },
  { q: "Who can see the notes I write on the calendar?", a: "Only you, unless you tick Post as public. Public notes are shown to every admin and employee, never to applicants.", roles: ["admin", "employee"] },
  { q: "A page shows an error or will not load", a: "Refresh the page first. If it still fails, report it below and say what you clicked. Administrators: after an update, run the database migration (alembic upgrade head) and restart the backend." },
  { q: "How do I change my password or sign out of other devices?", a: "Open Account Settings from the profile menu. Changing your password signs out your other sessions." },
];

function Stars({ value }: { value: number }) {
  return <span className="inline-flex" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`size-4 ${i <= value ? "fill-amber-400 text-amber-500" : "text-slate-300"}`} aria-hidden />)}</span>;
}

function FaqList() {
  const { user } = useAuth();
  const [open, setOpen] = useState<number | null>(null);
  const items = FAQ.filter((f) => !f.roles || (user && f.roles.includes(user.role)));
  return (
    <Card className="divide-y divide-slate-100">
      {items.map((f, i) => (
        <div key={f.q}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm font-medium text-slate-900 hover:bg-slate-50">
            {f.q}<ChevronDown className={`size-4 shrink-0 text-slate-500 transition-transform ${open === i ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {open === i && <p className="px-5 pb-4 text-sm text-slate-600">{f.a}</p>}
        </div>
      ))}
      <p className="px-5 py-3 text-sm text-slate-600">Did not find your answer? Use <strong>Contact us</strong> to send a message.</p>
    </Card>
  );
}

function ContactForm({ onSent }: { onSent: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<TicketKind>("problem");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const send = useMutation({
    mutationFn: async () => (await api.post<Ticket>("/help/tickets", { kind, subject, body, page: null })).data,
    onSuccess: () => { toast.success("Thank you. Your message was sent."); setSubject(""); setBody(""); void qc.invalidateQueries({ queryKey: ["help-mine"] }); onSent(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const valid = subject.trim().length >= 3 && body.trim().length >= 10;
  return (
    <Card className="p-5">
      <form onSubmit={(e) => { e.preventDefault(); if (valid) send.mutate(); }} className="space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">What would you like to do?</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {KINDS.map((k) => (
              <label key={k.value} className={`cursor-pointer rounded-lg border p-3 text-sm ${kind === k.value ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <input type="radio" name="kind" className="sr-only" checked={kind === k.value} onChange={() => setKind(k.value)} />
                <span className="block font-medium text-slate-900">{k.label}</span><span className="text-xs text-slate-600">{k.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Subject" htmlFor="help-subject" required><TextInput id="help-subject" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label="Details" htmlFor="help-body" required hint={kind === "problem" ? "What did you do, what did you expect, and what happened instead?" : undefined}>
          <Textarea id="help-body" rows={6} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">Sent to the administrators. Please do not include passwords.</p>
          <Button type="submit" disabled={!valid} loading={send.isPending}>Send</Button>
        </div>
      </form>
    </Card>
  );
}

function MyRequests() {
  const q = useQuery({ queryKey: ["help-mine"], queryFn: async () => (await api.get<Ticket[]>("/help/tickets/mine")).data });
  if (q.isLoading) return <Spinner />;
  const rows = q.data ?? [];
  if (!rows.length) return <Card><EmptyState title="Nothing sent yet" description="Problems, feedback and ideas you send appear here, with our reply." /></Card>;
  return (
    <ul className="space-y-3">
      {rows.map((t) => (
        <li key={t.id}>
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2"><Badge tone="slate">{KIND_LABEL[t.kind] ?? t.kind}</Badge><Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge><span className="text-xs text-slate-500">{formatDateTime(t.created_at)}</span></div>
            <h3 className="mt-2 text-sm font-semibold text-slate-900">{t.subject}</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{t.body}</p>
            {t.admin_reply && <div className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-slate-800"><span className="block text-xs font-semibold text-brand-700">Reply{t.replied_at ? ` · ${formatDateTime(t.replied_at)}` : ""}</span><span className="whitespace-pre-wrap">{t.admin_reply}</span></div>}
          </Card>
        </li>
      ))}
    </ul>
  );
}

interface InboxPage extends Page<TicketAdmin> { assessment_rating_average: number | null; assessment_rating_count: number }

function Inbox() {
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useUrlState("kind");
  const [status, setStatus] = useUrlState("status");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["help-inbox", kind, status, page],
    queryFn: async () => (await api.get<InboxPage>("/help/tickets", { params: { kind: kind || undefined, status: status || undefined, page, page_size: 10 } })).data,
  });
  const [replying, setReplying] = useState<number | null>(null);
  const [reply, setReply] = useState("");
  const update = useMutation({
    mutationFn: async (v: { id: number; status?: TicketStatus; reply?: string }) => (await api.patch<Ticket>(`/help/tickets/${v.id}`, { status: v.status, reply: v.reply })).data,
    onSuccess: () => { setReplying(null); setReply(""); void qc.invalidateQueries({ queryKey: ["help-inbox"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const d = q.data;
  return (
    <>
      {d && d.assessment_rating_count > 0 && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
          <MessageSquareText className="size-5 text-brand-700" aria-hidden />
          <div className="text-sm"><span className="font-semibold text-slate-900">Assessment ratings</span> <span className="text-slate-600">from applicants after they finish a test</span></div>
          <div className="ml-auto flex items-center gap-2"><Stars value={Math.round(d.assessment_rating_average ?? 0)} /><span className="text-sm font-semibold tabular-nums">{d.assessment_rating_average?.toFixed(1)}</span><span className="text-xs text-slate-500">({d.assessment_rating_count} rating{d.assessment_rating_count === 1 ? "" : "s"})</span></div>
        </Card>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <Select aria-label="Filter by type" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}>
          <option value="">All types</option><option value="problem">Problems</option><option value="feedback">Feedback</option><option value="suggestion">Suggestions</option><option value="assessment">Assessment ratings</option>
        </Select>
        <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Any status</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option>
        </Select>
      </div>
      {q.isLoading ? <Spinner /> : !d?.items.length ? <Card><EmptyState title="Nothing here" description="No requests match these filters." /></Card> : (
        <ul className="space-y-3">
          {d.items.map((t) => (
            <li key={t.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="slate">{KIND_LABEL[t.kind] ?? t.kind}</Badge><Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>
                  {t.rating != null && <Stars value={t.rating} />}
                  <span className="text-xs text-slate-500">{t.user_name} ({t.user_role}) · {formatDateTime(t.created_at)}{t.page ? ` · from ${t.page}` : ""}</span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-slate-900">{t.subject}</h3>
                {t.body && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{t.body}</p>}
                {t.admin_reply && <div className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-slate-800"><span className="block text-xs font-semibold text-brand-700">Your reply</span><span className="whitespace-pre-wrap">{t.admin_reply}</span></div>}
                {t.kind !== "assessment" && (replying === t.id ? (
                  <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) update.mutate({ id: t.id, reply }); }}>
                    <Textarea aria-label="Reply" rows={3} maxLength={2000} autoFocus value={reply} onChange={(e) => setReply(e.target.value)} />
                    <div className="mt-2 flex justify-end gap-2"><Button type="button" size="sm" variant="secondary" onClick={() => setReplying(null)}>Cancel</Button><Button type="submit" size="sm" disabled={!reply.trim()} loading={update.isPending}>Send reply</Button></div>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => { setReplying(t.id); setReply(t.admin_reply ?? ""); }}>{t.admin_reply ? "Edit reply" : "Reply"}</Button>
                    {t.status !== "resolved" && <Button size="sm" variant="secondary" onClick={() => update.mutate({ id: t.id, status: "resolved" })}>Mark resolved</Button>}
                    {t.status === "resolved" && <Button size="sm" variant="secondary" onClick={() => update.mutate({ id: t.id, status: "open" })}>Reopen</Button>}
                  </div>
                ))}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {d && d.pages > 1 && <div className="mt-4"><Pagination page={page} pages={d.pages} total={d.total} pageSize={d.page_size} onPage={setPage} /></div>}
    </>
  );
}

type Tab = "faq" | "contact" | "mine" | "inbox";

export default function HelpCenterPage() {
  const { user } = useAuth();
  const [tabParam, setTabParam] = useUrlState("tab");
  const isAdmin = user?.role === "admin";
  const tabs = useMemo(() => [
    { id: "faq" as Tab, label: "Help & FAQ" }, { id: "contact" as Tab, label: "Contact us" }, { id: "mine" as Tab, label: "My requests" },
    ...(isAdmin ? [{ id: "inbox" as Tab, label: "Inbox" }] : []),
  ], [isAdmin]);
  const tab: Tab = tabs.some((t) => t.id === tabParam) ? (tabParam as Tab) : "faq";
  return (
    <>
      <PageHeader title="Help Center" description="Answers to common questions, and a way to report a problem, give feedback or suggest an improvement." />
      <div role="tablist" aria-label="Help Center" className="mb-5 flex flex-wrap border-b border-slate-200">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTabParam(t.id === "faq" ? "" : t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t.id ? "border-brand-700 text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{t.label}</button>
        ))}
      </div>
      {tab === "faq" && <><FaqList /><p className="mt-4 flex items-center gap-2 text-sm text-slate-600"><LifeBuoy className="size-4" aria-hidden /> Still stuck? Open the <button type="button" className="font-medium text-brand-700 underline" onClick={() => setTabParam("contact")}>Contact us</button> tab.</p></>}
      {tab === "contact" && <ContactForm onSent={() => setTabParam("mine")} />}
      {tab === "mine" && <MyRequests />}
      {tab === "inbox" && isAdmin && <Inbox />}
      {tab === "inbox" && !isAdmin && <Alert kind="warning">Only administrators can read the inbox.</Alert>}
    </>
  );
}
