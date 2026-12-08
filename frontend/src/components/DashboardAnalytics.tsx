import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/services/api";
import { Card } from "@/components/ui";
import type { Analytics } from "@/types";

const pct = (v: number | null) => (v == null ? "n/a" : `${v}%`);

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="text-sm text-slate-600">{label}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}

/** A short hiring summary for the dashboard: four numbers and two charts. Rates always say what they are out of. */
export default function DashboardAnalytics() {
  const { data } = useQuery({ queryKey: ["analytics", "dashboard"], queryFn: async () => (await api.get<Analytics>("/analytics/recruitment")).data, retry: false });
  if (!data || data.totals.applications === 0) return null;
  const { totals, rates, denominators } = data;
  return (
    <section aria-label="Hiring summary" className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">Hiring summary</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Applications" value={totals.applications} hint={`${totals.pending} pending review`} />
        <Tile label="Approval rate" value={pct(rates.approval_rate)} hint={`of ${denominators.decided ?? 0} decided`} />
        <Tile label="Test completion" value={pct(rates.completion_rate)} hint={`of ${denominators.scheduled ?? 0} scheduled`} />
        <Tile label="Selection rate" value={pct(rates.selection_rate)} hint={`of ${denominators.shortlisted ?? 0} shortlisted`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-3 font-semibold text-slate-900">Hiring funnel</h3>
          <div className="h-60" role="img" aria-label="Bar chart of applicants at each hiring stage">
            <ResponsiveContainer><BarChart data={data.funnel} layout="vertical" margin={{ left: 30 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" allowDecimals={false} /><YAxis type="category" dataKey="stage" width={150} tick={{ fontSize: 12 }} /><Tooltip /><Bar dataKey="count" fill="#1d4ed8" /></BarChart></ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-4">
          <h3 className="mb-3 font-semibold text-slate-900">Applications per month</h3>
          {data.applications_by_month.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">No data yet.</p> : (
            <div className="h-60" role="img" aria-label="Bar chart of applications received each month">
              <ResponsiveContainer><BarChart data={data.applications_by_month}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#0f766e" name="Applications" /></BarChart></ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
