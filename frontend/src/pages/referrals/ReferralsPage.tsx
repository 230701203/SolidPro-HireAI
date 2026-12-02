import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Share2, UserPlus } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, PageHeader, Pagination, Select, Spinner, TableWrap, TextInput, td, th, useDebounced } from "@/components/ui";
import { ApplicationStatusBadge } from "@/components/badges";
import ShareDialog from "@/components/ShareDialog";
import { useToast } from "@/components/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { formatDate, formatDateTime } from "@/utils/format";
import { EMPLOYMENT_LABELS, WORK_MODE_LABELS } from "@/utils/labels";
import type { ApplicationStatus, Page, ReferralItem, ReferralStatus, ShareableOpening } from "@/types";

const STATUS: Record<ReferralStatus, { label: string; tone: "slate" | "blue" | "green" | "amber" | "red" }> = {
  pending: { label: "Invited", tone: "blue" },
  registered: { label: "Registered", tone: "amber" },
  applied: { label: "Applied", tone: "green" },
  expired: { label: "Link expired", tone: "slate" },
  revoked: { label: "Revoked", tone: "red" },
};

type Target = { id: number | null; title?: string } | null;

export default function ReferralsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const qc = useQueryClient();
  const toast = useToast();
  const [target, setTarget] = useState<Target>(null);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [jobSearch, setJobSearch] = useState("");
  const [page, setPage] = useState(1);
  const [revoking, setRevoking] = useState<ReferralItem | null>(null);
  const debounced = useDebounced(search);
  useEffect(() => setPage(1), [debounced, status, scope]);

  const jobs = useQuery({ queryKey: ["referrals", "openings"], queryFn: async () => (await api.get<ShareableOpening[]>("/referrals/shareable-openings")).data });
  const list = useQuery({
    queryKey: ["referrals", "list", scope, status, debounced, page],
    queryFn: async () => (await api.get<Page<ReferralItem>>("/referrals", { params: { scope, status: status || undefined, search: debounced || undefined, page, page_size: 15 } })).data,
  });
  const revoke = useMutation({
    mutationFn: async (id: number) => api.post(`/referrals/${id}/revoke`),
    onSuccess: () => { toast.success("Invite revoked. The link no longer works."); setRevoking(null); void qc.invalidateQueries({ queryKey: ["referrals"] }); },
    onError: (e) => { toast.error(errorMessage(e)); setRevoking(null); },
  });

  const shown = (jobs.data ?? []).filter((j) => !jobSearch.trim() || `${j.title} ${j.category_name}`.toLowerCase().includes(jobSearch.trim().toLowerCase()));

  return (
    <>
      <PageHeader
        title="Referrals"
        description="Share any open position with someone by link or email, and see who joined and applied through your invites. Referrals are information for reviewers only; they never affect scoring."
        actions={<Button onClick={() => setTarget({ id: null })}><UserPlus className="size-4" /> General invite</Button>}
      />

      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <h2 className="flex-1 font-semibold text-slate-900">Open positions you can share</h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <TextInput aria-label="Search open positions" placeholder="Search positions" className="pl-9" value={jobSearch} onChange={(e) => setJobSearch(e.target.value)} />
          </div>
        </div>
        {jobs.isLoading ? <Spinner /> : jobs.error ? <ErrorState message={errorMessage(jobs.error)} onRetry={() => void jobs.refetch()} /> : shown.length === 0 ? (
          <EmptyState title="No open positions" description={jobSearch ? "No position matches your search." : "There is nothing to share right now. You can still send a general invite."} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{j.title}</p>
                  <p className="text-xs text-slate-500">{j.category_name} · {EMPLOYMENT_LABELS[j.employment_type as keyof typeof EMPLOYMENT_LABELS] ?? j.employment_type} · {WORK_MODE_LABELS[j.work_mode as keyof typeof WORK_MODE_LABELS] ?? j.work_mode}{j.location ? ` · ${j.location}` : ""}{j.deadline ? ` · apply by ${formatDate(j.deadline)}` : ""}</p>
                </div>
                <Button variant="secondary" aria-label={`Share ${j.title}`} onClick={() => setTarget({ id: j.id, title: j.title })}><Share2 className="size-4" /> Share</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
          <h2 className="mr-auto self-center font-semibold text-slate-900">{scope === "all" ? "All referrals" : "My referrals"}</h2>
          {isAdmin && (
            <Select aria-label="Whose referrals" className="w-full sm:w-40" value={scope} onChange={(e) => setScope(e.target.value as "mine" | "all")}>
              <option value="mine">Mine</option><option value="all">Everyone's</option>
            </Select>
          )}
          <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <TextInput aria-label="Search referrals" placeholder="Search name, email or position" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select aria-label="Filter by status" className="w-full sm:w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {(Object.keys(STATUS) as ReferralStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
          </Select>
        </div>
        {list.isLoading ? <Spinner /> : list.error || !list.data ? <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} /> : list.data.items.length === 0 ? (
          <EmptyState title="No referrals yet" description={status || debounced ? "Try changing the filters." : "Share a position above to create your first invite link."} />
        ) : (
          <>
            <TableWrap>
              <thead><tr><th className={th}>Who</th><th className={th}>Position</th>{scope === "all" && <th className={th}>Referred by</th>}<th className={th}>Status</th><th className={th}>Link</th><th className={`${th} text-right`}>Actions</th></tr></thead>
              <tbody>
                {list.data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className={td}>
                      <span className="block font-medium text-slate-900">{r.referee_name ?? r.invitee_name ?? r.invitee_email ?? "Link not used yet"}</span>
                      <span className="block text-xs text-slate-500">{r.invitee_email ?? (r.channel === "link" ? "Shared by link" : "")}</span>
                    </td>
                    <td className={td}>{r.opening_title ?? <span className="text-slate-500">General invite</span>}</td>
                    {scope === "all" && <td className={td}>{r.referrer_name}</td>}
                    <td className={td}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                        {r.application_status && <ApplicationStatusBadge status={r.application_status as ApplicationStatus} />}
                      </div>
                    </td>
                    <td className={`${td} text-xs text-slate-600`}>{r.status === "pending" ? `Expires ${formatDateTime(r.expires_at)}` : r.status === "expired" ? `Expired ${formatDate(r.expires_at)}` : `Created ${formatDate(r.created_at)}`}</td>
                    <td className={`${td} text-right`}>
                      {r.status === "pending" && <Button variant="secondary" aria-label={`Revoke invite for ${r.invitee_name ?? r.invitee_email ?? "link"}`} onClick={() => setRevoking(r)}>Revoke</Button>}
                      {r.status === "expired" && r.opening_id && <Button variant="secondary" onClick={() => setTarget({ id: r.opening_id, title: r.opening_title ?? undefined })}>New link</Button>}
                      {r.application_id && isAdmin && <Link to={`/applications/${r.application_id}`} className="ml-2 text-sm font-medium text-brand-700 hover:underline">View application</Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} pageSize={list.data.page_size} onPage={setPage} />
          </>
        )}
      </Card>

      {target && <ShareDialog openingId={target.id} openingTitle={target.title} onClose={() => setTarget(null)} />}
      {revoking && (
        <ConfirmDialog open title="Revoke invite" message="The link will stop working immediately. You can create a new one at any time." confirmLabel="Revoke" danger
          loading={revoke.isPending} onConfirm={() => revoke.mutate(revoking.id)} onCancel={() => setRevoking(null)} />
      )}
    </>
  );
}
