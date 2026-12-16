import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { useAuth } from "@/contexts/AuthContext";
import { Alert, Badge, Button, Card, ErrorState, PageHeader, Select, Spinner, TextInput } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ItemCard, OverrideDialog } from "@/pages/results/ResultDetailPage";
import { formatDateTime, humanize } from "@/utils/format";
import type { EvalDetail, EvalItem, ReviewerOption } from "@/types";

/** Test Evaluation workspace: one answer at a time, with a progress rail, then approve. */
export default function EvaluationWorkspacePage() {
  const evalId = Number(useParams().id);
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [onlyOpen, setOnlyOpen] = useState<boolean | null>(null); // null = decide from the data once loaded
  const [idx, setIdx] = useState(0);
  const [override, setOverride] = useState<EvalItem | null>(null);
  const [comment, setComment] = useState("");

  const { data: e, isLoading, error, refetch } = useQuery({ queryKey: ["evaluation", evalId], queryFn: async () => (await api.get<EvalDetail>(`/evaluations/${evalId}`)).data });
  const isAdmin = user?.role === "admin";
  const reviewers = useQuery({ enabled: isAdmin, queryKey: ["evaluation-reviewers", evalId], queryFn: async () => (await api.get<ReviewerOption[]>(`/evaluations/${evalId}/reviewers`)).data });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["evaluation", evalId] }); void qc.invalidateQueries({ queryKey: ["evaluations"] }); void qc.invalidateQueries({ queryKey: ["evaluation-queue"] }); };
  const act = useMutation({
    mutationFn: async (v: { path: string; body?: unknown; ok: string }) => { await api.post(v.path, v.body ?? {}); return v.ok; },
    onSuccess: (ok) => { refresh(); toast.success(ok); },
    onError: (er) => toast.error(errorMessage(er)),
  });
  const addComment = useMutation({ mutationFn: () => api.post(`/evaluations/${evalId}/comments`, { body: comment }), onSuccess: () => { setComment(""); refresh(); }, onError: (er) => toast.error(errorMessage(er)) });

  const all = useMemo(() => (e ? e.groups.flatMap((g) => g.items.map((it) => ({ ...it, _title: g.title }))) : []), [e]);
  const open = all.filter((i) => i.final_marks == null);
  const filterOpen = onlyOpen ?? open.length > 0;
  const list = filterOpen && open.length > 0 ? open : all;
  useEffect(() => { if (idx > list.length - 1) setIdx(Math.max(0, list.length - 1)); }, [list.length, idx]);

  if (isLoading) return <Spinner variant="page" />;
  if (error || !e) return <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card>;
  const final = e.status === "final";
  const cur = list[idx];
  const mine = e.reviewer_id === user?.id;
  const assign = (user_id: number | null, ok: string) => act.mutate({ path: `/evaluations/${evalId}/assign`, body: { user_id }, ok });

  return (
    <>
      <PageHeader title={e.candidate_name} description={`${e.opening_title} · ${e.assessment_title}`}
        actions={<div className="flex items-center gap-3"><Link to={`/results/${evalId}`} className="text-sm text-brand-700 hover:underline">Full result</Link><Link to="/evaluation" className="text-sm text-brand-700 hover:underline">← Review queue</Link></div>} />
      {e.speech_is_mock && <div className="mb-4"><Alert kind="warning"><strong>MOCK speech-to-text.</strong> Listen to each recording and score it yourself.</Alert></div>}

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
        <Badge tone={final ? "green" : "blue"}>{final ? "Approved" : "In review"}</Badge>
        <span className="text-lg font-semibold tabular-nums text-slate-900">{e.total_obtained}<span className="text-sm font-normal text-slate-500"> / {e.total_marks}</span>{e.percentage != null && <span className="ml-2 text-sm font-normal text-slate-600">{e.percentage}%</span>}</span>
        <span className="text-sm text-slate-600">{open.length === 0 ? "Everything is scored" : `${open.length} of ${all.length} still need a score`}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">Reviewer: <strong className="text-slate-900">{e.reviewer_name ?? "nobody yet"}</strong></span>
          {!final && !e.reviewer_id && <Button size="sm" variant="secondary" title="Claim this review so others know you are on it" onClick={() => assign(user!.id, "You are now the reviewer.")}>Take this review</Button>}
          {!final && mine && <Button size="sm" variant="ghost" onClick={() => assign(null, "Returned to the queue.")}>Give back</Button>}
          {!final && isAdmin && reviewers.data && (
            <Select aria-label="Assign reviewer" className="w-44" value={e.reviewer_id ?? ""} onChange={(ev) => assign(ev.target.value ? Number(ev.target.value) : null, "Reviewer updated.")}>
              <option value="">Unassigned</option>
              {reviewers.data.map((r) => <option key={r.user_id} value={r.user_id}>{r.full_name}</option>)}
            </Select>
          )}
        </span>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <Card className="h-fit p-3">
          <label className="mb-2 flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" className="size-4 rounded border-slate-300" checked={filterOpen && open.length > 0} disabled={open.length === 0} onChange={(ev) => { setOnlyOpen(ev.target.checked); setIdx(0); }} /> Only items to score
          </label>
          <ol className="max-h-96 space-y-1 overflow-y-auto" aria-label="Items">
            {list.map((it, n) => (
              <li key={it.id}>
                <button type="button" onClick={() => setIdx(n)} aria-current={n === idx} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${n === idx ? "bg-brand-50 text-brand-900" : "hover:bg-slate-50"}`}>
                  <span className={`size-2 shrink-0 rounded-full ${it.final_marks == null ? "bg-amber-500" : "bg-emerald-500"}`} aria-label={it.final_marks == null ? "not scored" : "scored"} />
                  <span className="truncate">{humanize(it.section)} · Q{it.position}</span>
                </button>
              </li>
            ))}
          </ol>
        </Card>

        <div>
          {cur ? (
            <Card className="p-5">
              <p className="mb-3 text-xs text-slate-500">{cur._title} · item {idx + 1} of {list.length}</p>
              <ul><ItemCard key={cur.id} item={cur} canEdit={e.can_edit} evalId={evalId} onOverride={() => setOverride(cur)} /></ul>
              <div className="mt-4 flex items-center justify-between">
                <Button variant="secondary" size="sm" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ArrowLeft className="size-4" /> Previous</Button>
                <Button variant="secondary" size="sm" disabled={idx >= list.length - 1} onClick={() => setIdx(idx + 1)}>Next <ArrowRight className="size-4" /></Button>
              </div>
            </Card>
          ) : <Card className="p-5 text-sm text-slate-600">This assessment has no items.</Card>}

          <Card className="mt-4 p-5">
            {e.blockers.map((b) => <div key={b} className="mb-3"><Alert kind="warning">{b}</Alert></div>)}
            {final ? <p className="text-sm text-slate-700">Approved {formatDateTime(e.finalized_at)}. Release it, decide on the applicant or reopen it from the <Link to={`/results/${evalId}`} className="text-brand-700 hover:underline">full result</Link>.</p> : (
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={e.blockers.length > 0} loading={act.isPending && act.variables?.path.endsWith("finalize")} onClick={() => act.mutate({ path: `/evaluations/${evalId}/finalize`, ok: "Evaluation approved." })}>Approve evaluation</Button>
                <span className="text-xs text-slate-500">Approving locks the scores. You can release it to the applicant afterwards.</span>
              </div>
            )}
          </Card>

          <Card className="mt-4 p-5">
            <h2 className="mb-1 text-sm font-semibold text-slate-900">Reviewer comments</h2>
            <p className="mb-3 text-xs text-slate-500">Internal. Never shown to the applicant.</p>
            <div className="flex gap-2"><TextInput aria-label="Add a comment" placeholder="Add a comment" value={comment} onChange={(ev) => setComment(ev.target.value)} /><Button loading={addComment.isPending} disabled={!comment.trim()} onClick={() => addComment.mutate()}>Add</Button></div>
            <ul className="mt-3 space-y-2 text-sm">{e.comments.map((c) => <li key={c.id} className="border-b border-slate-100 pb-2">{c.body}<span className="block text-xs text-slate-500">{c.author ?? "unknown"} · {formatDateTime(c.created_at)}</span></li>)}</ul>
          </Card>
        </div>
      </div>
      {override && <OverrideDialog evalId={evalId} item={override} onClose={() => setOverride(null)} />}
    </>
  );
}
