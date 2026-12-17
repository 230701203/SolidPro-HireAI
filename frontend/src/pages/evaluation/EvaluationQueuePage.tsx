import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUrlPage, useUrlState, useResetPage } from "@/hooks/useUrlState";
import { api, errorMessage } from "@/services/api";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Spinner, TableWrap, td, th } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { timeAgo } from "@/utils/format";
import type { EvalListItem, Page, QueueSummary } from "@/types";

type Tab = "unassigned" | "mine" | "in_review" | "approved";
const TABS: { id: Tab; label: string; count: keyof QueueSummary }[] = [
  { id: "unassigned", label: "Unassigned", count: "unassigned" },
  { id: "mine", label: "My queue", count: "mine" },
  { id: "in_review", label: "All in review", count: "in_review" },
  { id: "approved", label: "Approved", count: "approved" },
];

/** Test Evaluation: the review queue. Take a result, then work through it in the review workspace. */
export default function EvaluationQueuePage() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [tabParam, setTab] = useUrlState("tab");
  const tab: Tab = (TABS.find((t) => t.id === tabParam)?.id ?? (user?.role === "employee" ? "mine" : "unassigned")) as Tab;
  const [page, setPage] = useUrlPage();
  useResetPage(setPage, [tab]);

  const summary = useQuery({ queryKey: ["evaluation-queue", "summary"], queryFn: async () => (await api.get<QueueSummary>("/evaluations/queue-summary")).data, refetchInterval: 30_000 });
  const params: Record<string, string | number | boolean> = { page, page_size: 15 };
  if (tab === "unassigned") { params.status = "draft"; params.reviewer = "none"; }
  if (tab === "mine") { params.status = "draft"; params.reviewer = "me"; }
  if (tab === "in_review") params.status = "draft";
  if (tab === "approved") params.status = "final";
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["evaluations", "queue", tab, page], queryFn: async () => (await api.get<Page<EvalListItem>>("/evaluations", { params })).data });

  const navigate = useNavigate();
  const take = useMutation({
    mutationFn: async (id: number) => api.post(`/evaluations/${id}/assign`, { user_id: user?.id }),
    onSuccess: (_r, id) => { toast.success("Added to your queue."); void qc.invalidateQueries({ queryKey: ["evaluations"] }); void qc.invalidateQueries({ queryKey: ["evaluation-queue"] }); navigate(`/evaluation/${id}`); },
    onError: (e) => { toast.error(errorMessage(e)); void qc.invalidateQueries({ queryKey: ["evaluations"] }); void qc.invalidateQueries({ queryKey: ["evaluation-queue"] }); },
  });

  return (
    <>
      <PageHeader title="Test Evaluation" description="Review submitted assessments: use Take and review to claim a result as yours and open it, score what needs a person, then approve it. Scores are advisory; people decide." />
      <div role="tablist" aria-label="Review queue" className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => setTab(t.id)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${tab === t.id ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
            {t.label}{summary.data ? <span className={`ml-2 rounded-full px-1.5 text-xs ${tab === t.id ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{summary.data[t.count]}</span> : null}
          </button>
        ))}
      </div>
      <Card>
        {isLoading ? <Spinner /> : error || !data ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : data.items.length === 0 ? (
          <EmptyState title={tab === "mine" ? "Your queue is empty" : tab === "unassigned" ? "Nothing waiting" : "Nothing here"} description={tab === "mine" ? "Take a result from the Unassigned tab to start reviewing." : "Results appear here after applicants submit their tests."} />
        ) : (
          <>
            <TableWrap>
              <thead><tr><th className={th}>Applicant</th><th className={th}>Submitted</th><th className={th}>Score</th><th className={th}>To score</th><th className={th}>Reviewer</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((r) => {
                  const mine = r.reviewer_id === user?.id;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className={td}><Link to={`/evaluation/${r.id}`} className="font-medium text-slate-900 hover:underline">{r.candidate_name}</Link><span className="block text-xs text-slate-500">{r.opening_title}</span></td>
                      <td className={`${td} text-sm`}>{r.test_date ? timeAgo(r.test_date) : "—"}</td>
                      <td className={`${td} tabular-nums`}>{r.total_obtained}/{r.total_marks}{r.percentage != null && <span className="ml-1 text-xs text-slate-500">({r.percentage}%)</span>}</td>
                      <td className={td}>{r.status === "final" ? <Badge tone="green">Approved</Badge> : r.unresolved > 0 ? <Badge tone="amber">{r.unresolved} to score</Badge> : <Badge tone="blue">Ready to approve</Badge>}</td>
                      <td className={td}>{r.reviewer_name ? (mine ? <Badge tone="blue">You</Badge> : r.reviewer_name) : <span className="text-slate-400">—</span>}</td>
                      <td className={`${td} text-right`}>
                        {r.status === "final" ? <Link to={`/results/${r.id}`} className="text-sm text-brand-700 hover:underline">View result</Link>
                          : !r.reviewer_id ? <Button size="sm" variant="secondary" loading={take.isPending && take.variables === r.id} title="Add this result to your queue and open it for scoring" onClick={() => take.mutate(r.id)}>Take and review</Button>
                          : <Link to={`/evaluation/${r.id}`} className="text-sm font-medium text-brand-700 hover:underline">{mine ? "Continue review" : "Open"}</Link>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
            <Pagination page={data.page} pages={data.pages} total={data.total} pageSize={data.page_size} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
