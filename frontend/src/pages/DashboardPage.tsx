import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bell, Briefcase, ExternalLink, CheckCircle2, ClipboardList, FileText, ShieldCheck, UserCheck, UserCog, Users } from "lucide-react";
import { GOOD_NEWS_STATUSES, PENDING_STATUSES } from "@/utils/labels";
import { useAuth } from "@/contexts/AuthContext";
import { api, errorMessage } from "@/services/api";
import { Alert, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner, TableWrap, td, th } from "@/components/ui";
import { OPEN_NOTIFICATIONS_EVENT } from "@/components/NotificationCenter";
import DashboardAnalytics from "@/components/DashboardAnalytics";
import { ApplicationStatusBadge } from "@/components/badges";
import { formatDateTime, timeAgo } from "@/utils/format";
import { PERMISSION_LABELS } from "@/utils/permissions";
import type { ApplicationListItem, DashboardSummary, Page, RecentPerson } from "@/types";

const FIVE = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5";
const FOUR = "grid gap-4 sm:grid-cols-2 xl:grid-cols-4";

function StatCard({ label, value, hint, icon: Icon, to, tone = "blue" }: { label: string; value: number; hint?: string; icon: typeof Users; to?: string; tone?: "blue" | "amber" | "slate" | "red" }) {
  const tones = { blue: "bg-brand-50 text-brand-700", amber: "bg-amber-50 text-amber-700", slate: "bg-slate-100 text-slate-600", red: "bg-red-50 text-red-700" };
  const body = (
    <Card className="h-full p-5 transition-shadow hover:shadow-[0_4px_20px_rgba(30,58,138,0.14)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[15px] font-medium text-slate-900">{label}</p>
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}><Icon className="size-[18px]" aria-hidden /></span>
      </div>
      <p className="mt-2 text-3xl font-bold tabular-nums text-brand-700">{value}</p>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </Card>
  );
  return to ? <Link to={to} className="block rounded-2xl">{body}</Link> : body;
}

/** The latest applications: the applicant's own, or the ones the signed-in reviewer may see. */
function RecentApplications({ staff }: { staff: boolean }) {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", "recent-applications", staff],
    queryFn: async () => (await api.get<Page<ApplicationListItem>>("/applications", { params: { page_size: 5 } })).data,
    retry: false,
  });
  const rows = data?.items ?? [];
  const all = staff ? "/applications" : "/my-applications";
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-1">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Recent applications</h2>
          <p className="text-sm text-slate-500">{staff ? "The most recent applications you can review" : "Your most recently submitted applications"}</p>
        </div>
        <Link to={all}><Button>{staff ? "View all applications" : "View my applications"}</Button></Link>
      </div>
      {isLoading ? <Spinner /> : rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">{staff ? "No applications yet." : "You have not applied to any position yet."}</p>
      ) : (
        <TableWrap>
          <thead><tr><th className={th}>#</th>{staff && <th className={th}>Applicant</th>}<th className={th}>Opening</th><th className={th}>Submitted</th><th className={th}>Status</th><th className={`${th} text-right`}>Actions</th></tr></thead>
          <tbody>
            {rows.map((a, i) => (
              <tr key={a.id} className="hover:bg-slate-50/60">
                <td className={`${td} text-slate-500`}>{i + 1}</td>
                {staff && <td className={td}><span className="block font-medium text-slate-900">{a.candidate_name}</span><span className="block text-xs text-slate-500">{a.candidate_email}</span></td>}
                <td className={`${td} font-medium text-slate-900`}>{a.opening_title}</td>
                <td className={`${td} text-slate-600`}>{formatDateTime(a.submitted_at)}</td>
                <td className={td}><ApplicationStatusBadge status={a.status} /></td>
                <td className={`${td} text-right`}><Link to={staff ? `/applications/${a.id}` : `/my-applications/${a.id}`} aria-label={`Open application for ${a.opening_title}`} className="inline-flex size-8 items-center justify-center rounded-lg text-brand-700 hover:bg-brand-50"><ExternalLink className="size-4" aria-hidden /></Link></td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}

function RecentList({ title, people, empty, to }: { title: string; people: RecentPerson[]; empty: string; to: string }) {
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <Link to={to} className="text-sm font-medium text-brand-700 hover:underline">View all</Link>
      </div>
      {people.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {people.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{p.full_name}</p>
                <p className="truncate text-xs text-slate-500">{p.email}</p>
              </div>
              <span className="shrink-0 text-xs text-slate-500">{timeAgo(p.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AdminDashboard({ d }: { d: DashboardSummary }) {
  const c = d.cards!;
  const series = (d.registrations_by_day ?? []).map((r) => ({ ...r, label: r.date.slice(5) }));
  return (
    <>
      {c.pending_employee_approvals > 0 && (
        <div className="mb-6">
          <Alert kind="warning">
            {c.pending_employee_approvals} employee registration{c.pending_employee_approvals > 1 ? "s are" : " is"} waiting for your approval.{" "}
            <Link to="/admin/users?role=employee&status=pending_approval" className="font-medium underline">Review now</Link>
          </Alert>
        </div>
      )}
      <div className={FOUR}>
        <StatCard label="Total applicants" hint="Registered candidates" value={c.total_applicants} icon={Users} to="/admin/users?role=applicant" />
        <StatCard label="Active employees" hint="Can sign in now" value={c.total_employees} icon={UserCheck} to="/admin/users?role=employee&status=active" />
        <StatCard label="Pending approvals" hint="Awaiting your decision" value={c.pending_employee_approvals} icon={UserCog} tone="amber" to="/admin/users?role=employee&status=pending_approval" />
        <StatCard label="Suspended / deactivated" hint="Cannot sign in" value={c.suspended_accounts} icon={ShieldCheck} tone="red" to="/admin/users?status=suspended,deactivated" />
      </div>
      <div className={`mt-4 ${FOUR}`}>
        <StatCard label="Total openings" hint="Draft, published and closed" value={c.total_openings} icon={Briefcase} to="/openings" tone="slate" />
        <StatCard label="Published openings" hint="Accepting applications" value={c.active_openings} icon={Briefcase} to="/openings?status=published" />
        <StatCard label="Applications" hint="All submitted" value={c.total_applications} icon={FileText} to="/applications" tone="slate" />
        <StatCard label="Awaiting review" hint="Not yet picked up" value={c.pending_application_reviews} icon={ClipboardList} to={`/applications?status=${PENDING_STATUSES}`} tone="amber" />
      </div>
      <div className="mt-6"><DashboardAnalytics /></div>
      <Card className="mt-6 p-5">
        <h2 className="text-lg font-bold text-slate-900">New registrations, last 30 days</h2>
        <div className="mt-4 h-64" role="img" aria-label="Bar chart of new applicant and employee registrations per day">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="applicants" name="Applicants" stackId="a" fill="#1e3a8a" />
              <Bar dataKey="employees" name="Employees" stackId="a" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="mt-6"><RecentApplications staff /></div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <RecentList title="Newly registered applicants" people={d.recent_applicants ?? []} empty="No applicants yet." to="/admin/users?role=applicant" />
        <RecentList title="Employee requests awaiting approval" people={d.recent_employee_requests ?? []} empty="Nothing is waiting for approval." to="/admin/users?role=employee&status=pending_approval" />
      </div>
      <p className="mt-6 text-xs text-slate-500">AI resume analysis and assessment metrics will appear here in later phases.</p>
    </>
  );
}



export default function DashboardPage() {
  const { user, hasPermission } = useAuth();
  const canReview = hasPermission("review_applications");
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["dashboard", user?.id],
    queryFn: async () => (await api.get<DashboardSummary>("/dashboard/summary")).data,
  });

  if (!user) return null;
  const titles = { admin: "Admin dashboard", employee: "Employee dashboard", applicant: "My dashboard" };

  return (
    <>
      <PageHeader title={titles[user.role]} description={`Welcome back, ${user.full_name}.`} />

      {isLoading ? (
        <Spinner />
      ) : error || !data ? (
        <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card>
      ) : user.role === "admin" ? (
        <AdminDashboard d={data} />
      ) : user.role === "employee" ? (
        <div className="space-y-6">
          {data.stats && (
            <div className={FIVE}>
              <StatCard label="Assigned openings" hint="Openings you can work on" value={data.stats.assigned_openings ?? 0} icon={Briefcase} to="/openings" tone="slate" />
              <StatCard label="Applicants" hint="On your openings" value={data.stats.assigned_applicants ?? 0} icon={Users} to={canReview ? "/applications" : undefined} tone="slate" />
              <StatCard label="Pending reviews" hint="Waiting for you" value={data.stats.pending_reviews ?? 0} icon={ClipboardList} to={canReview ? `/applications?status=${PENDING_STATUSES}` : undefined} tone="amber" />
              <StatCard label="Approved" hint="Sent to assessment" value={data.stats.approved ?? 0} icon={CheckCircle2} to={canReview ? "/applications?status=approved" : undefined} />
              <StatCard label="Shortlisted" hint="After evaluation" value={data.stats.shortlisted ?? 0} icon={CheckCircle2} to={canReview ? `/applications?status=${GOOD_NEWS_STATUSES}` : undefined} />
            </div>
          )}
          {hasPermission("view_analytics") && <DashboardAnalytics />}
          {hasPermission("review_applications") && <RecentApplications staff />}
          <Card className="p-6">
            <h2 className="text-lg font-bold text-slate-900">Your access</h2>
            {data.permissions && data.permissions.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {data.permissions.map((p) => <Badge key={p} tone="blue">{PERMISSION_LABELS[p] ?? p}</Badge>)}
              </div>
            ) : (
              <EmptyState title="No permissions assigned yet" description="An administrator controls which recruitment functions you can use. Contact them to request access." />
            )}
            <p className="mt-4 text-xs text-slate-500">You only see openings you were assigned to or created.</p>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          {data.stats && (
            <div className={FIVE}>
              <StatCard label="Applications" hint="All submitted" value={data.stats.total_applications ?? 0} icon={FileText} to="/my-applications" tone="slate" />
              <StatCard label="In progress" hint="Being reviewed" value={data.stats.under_review ?? 0} icon={ClipboardList} tone="amber" to={`/my-applications?status=${PENDING_STATUSES}`} />
              <StatCard label="Approved" hint="Moving to assessment" value={data.stats.approved ?? 0} icon={CheckCircle2} to="/my-applications?status=approved" />
              <StatCard label="Shortlisted / selected" hint="Good news" value={data.stats.shortlisted ?? 0} icon={CheckCircle2} to={`/my-applications?status=${GOOD_NEWS_STATUSES}`} />
              <StatCard label="Not selected" hint="Closed applications" value={data.stats.rejected ?? 0} icon={FileText} tone="slate" to="/my-applications?status=rejected" />
            </div>
          )}
          <RecentApplications staff={false} />
          <Card className="p-6">
            <div className="flex items-center justify-between text-sm"><h2 className="text-lg font-bold text-slate-900">Profile completion</h2><span className="tabular-nums">{data.profile_completion ?? 0}%</span></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={data.profile_completion ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion"><div className="h-full bg-brand-600" style={{ width: `${data.profile_completion ?? 0}%` }} /></div>
            {(data.profile_missing?.length ?? 0) > 0 && <p className="mt-2 text-sm text-slate-600">Still to add: {data.profile_missing!.join(", ")}. <Link to="/applicant/profile" className="font-medium text-brand-700 hover:underline">Complete profile</Link></p>}
          </Card>
          <Card className="p-6">
            <Link to="/jobs" className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline"><Briefcase className="size-4" /> Browse open positions</Link>
            <UnreadNotificationsLink fallback={data.unread_notifications} />
          </Card>
        </div>
      )}
    </>
  );
}

/** Live unread count (same source as the bell). Opens the notification panel instead of a page. */
function UnreadNotificationsLink({ fallback }: { fallback: number }) {
  const { data } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: async () => (await api.get<{ count: number }>("/notifications/unread-count")).data.count,
    refetchInterval: 30_000,
  });
  const n = data ?? fallback;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_NOTIFICATIONS_EVENT))} className="mt-3 flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
      <Bell className="size-4" /> {n} unread notification{n === 1 ? "" : "s"}
    </button>
  );
}
