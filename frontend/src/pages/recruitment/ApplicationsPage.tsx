import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useResetPage, useUrlPage, useUrlState } from "@/hooks/useUrlState";
import { api, errorMessage } from "@/services/api";
import { Card, EmptyState, ErrorState, PageHeader, Pagination, Select, Spinner, TableWrap, TextInput, td, th, useDebounced } from "@/components/ui";
import { ApplicationStatusBadge } from "@/components/badges";
import { formatDate } from "@/utils/format";
import { APPLICATION_STATUS_LABELS } from "@/utils/labels";
import type { ApplicantListItem, ApplicationListItem, ApplicationStatus, Page } from "@/types";

/** One list for applications and applicants: the same search box, with an optional "Group by applicant" view. */
export default function ApplicationsPage() {
  const [params, setParams] = useSearchParams();
  const grouped = params.get("group") === "applicant" || params.get("view") === "applicants"; // "view=applicants" is the old link
  const openingId = params.get("opening_id") || undefined;
  const [search, setSearch] = useUrlState("q");
  const [status, setStatus] = useUrlState("status");
  const [page, setPage] = useUrlPage();
  const debounced = useDebounced(search);
  useResetPage(setPage, [debounced, status, openingId, grouped]);
  const toggle = (on: boolean) => setParams((prev) => {
    const n = new URLSearchParams(prev);
    n.delete("view"); n.delete("page"); n.delete("status");
    if (on) n.set("group", "applicant"); else n.delete("group");
    return n;
  });

  const apps = useQuery({
    enabled: !grouped,
    queryKey: ["applications", debounced, status, openingId, page],
    queryFn: async () => (await api.get<Page<ApplicationListItem>>("/applications", { params: { search: debounced || undefined, status: status || undefined, opening_id: openingId, page, page_size: 15 } })).data,
  });
  const people = useQuery({
    enabled: grouped,
    queryKey: ["applicants", debounced, page],
    queryFn: async () => (await api.get<Page<ApplicantListItem>>("/applicants", { params: { search: debounced || undefined, page, page_size: 15 } })).data,
  });
  const q = grouped ? people : apps;
  const data = q.data;

  return (
    <>
      <PageHeader title="Applications" description={grouped ? "People who applied to openings you can access." : "Review applications for openings you can access."} />
      {openingId && !grouped && <p className="mb-3 text-sm text-slate-600">Filtered to one opening. <Link to="/applications" className="text-brand-700 hover:underline">Clear opening filter</Link></p>}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <TextInput aria-label="Search applications" placeholder={grouped ? "Search name, email or mobile" : "Search applicant or opening"} className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {!grouped && (
            <Select aria-label="Filter by status" className="w-full sm:w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {(Object.keys(APPLICATION_STATUS_LABELS) as ApplicationStatus[]).map((s) => <option key={s} value={s}>{APPLICATION_STATUS_LABELS[s]}</option>)}
            </Select>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="size-4 rounded border-slate-300" checked={grouped} onChange={(e) => toggle(e.target.checked)} /> Group by applicant
          </label>
        </div>
        {q.isLoading ? <Spinner /> : q.error || !data ? <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} /> : data.items.length === 0 ? (
          <EmptyState title={grouped ? "No applicants found" : "No applications found"} description="Try changing the filters." />
        ) : (
          <>
            {grouped ? <PeopleTable items={people.data?.items ?? []} /> : <ApplicationsTable items={apps.data?.items ?? []} />}
            <Pagination page={data.page} pages={data.pages} total={data.total} pageSize={data.page_size} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}

function PeopleTable({ items }: { items: ApplicantListItem[] }) {
  return (
    <TableWrap>
      <thead><tr><th className={th}>Applicant</th><th className={th}>Mobile</th><th className={th}>City</th><th className={th}>Qualification</th><th className={th}>Applications</th><th className={th}>Joined</th></tr></thead>
      <tbody>
        {items.map((a) => (
          <tr key={a.candidate_id} className="hover:bg-slate-50/60">
            <td className={td}><Link to={`/applicants/${a.candidate_id}`} className="font-medium text-slate-900 hover:underline">{a.full_name}</Link><span className="block text-xs text-slate-500">{a.email}</span></td>
            <td className={td}>{a.mobile ?? "—"}</td><td className={td}>{a.city ?? "—"}</td><td className={td}>{a.highest_qualification ?? "—"}</td>
            <td className={`${td} tabular-nums`}>{a.applications_count}</td><td className={td}>{formatDate(a.created_at)}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

function ApplicationsTable({ items }: { items: ApplicationListItem[] }) {
  return (
    <TableWrap>
      <thead><tr><th className={th}>Applicant</th><th className={th}>Opening</th><th className={th}>Status</th><th className={th}>Submitted</th></tr></thead>
      <tbody>
        {items.map((a) => (
          <tr key={a.id} className="hover:bg-slate-50/60">
            <td className={td}><Link to={`/applications/${a.id}`} className="font-medium text-slate-900 hover:underline">{a.candidate_name}</Link><span className="block text-xs text-slate-500">{a.candidate_email}</span>{a.referred_by && <span className="block text-xs text-brand-700">Referred by {a.referred_by}</span>}</td>
            <td className={td}>{a.opening_title}<span className="block text-xs text-slate-500">{a.category_name}</span></td>
            <td className={td}><ApplicationStatusBadge status={a.status} /></td>
            <td className={td}>{formatDate(a.submitted_at)}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
