import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/services/api";
import { Button, Card, ErrorState, Spinner } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/Toast";
import type { WatchersData } from "@/types";

/** Admin-only. Tick who monitors this applicant and, separately, who is notified about them. Renders nothing for other roles. */
export default function MonitoringTeam({ candidateId, bare = false }: { candidateId: number; bare?: boolean }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["watchers", candidateId];
  const { data, isLoading, error, refetch } = useQuery({ enabled: isAdmin, queryKey: key, queryFn: async () => (await api.get<WatchersData>(`/applicants/${candidateId}/watchers`)).data });
  const [sel, setSel] = useState<Record<number, boolean>>({}); // user id -> notify
  useEffect(() => { if (data) setSel(Object.fromEntries(data.watchers.map((w) => [w.user_id, w.notify]))); }, [data]);
  const save = useMutation({
    mutationFn: async () => (await api.put<WatchersData>(`/applicants/${candidateId}/watchers`, { watchers: Object.entries(sel).map(([id, notify]) => ({ user_id: Number(id), notify })) })).data,
    onSuccess: (d) => { qc.setQueryData(key, d); toast.success("Monitoring team saved."); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!isAdmin) return null;

  const watching = (id: number) => id in sel;
  const toggleWatch = (id: number) => setSel((s) => { const n = { ...s }; if (id in n) delete n[id]; else n[id] = true; return n; });
  const toggleNotify = (id: number) => setSel((s) => ({ ...s, [id]: !s[id] }));
  const saved = data ? JSON.stringify(data.watchers.map((w) => [w.user_id, w.notify]).sort()) : "";
  const now = JSON.stringify(Object.entries(sel).map(([id, n]) => [Number(id), n]).sort());
  const count = Object.keys(sel).length;

  const body = isLoading ? <Spinner /> : error || !data ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : (
    <>
      <p className="mb-3 text-sm text-slate-600">
        Choose the admins and employees who monitor this applicant, and which of them are notified about the applicant&apos;s activity.
        {count === 0 ? " Nobody is chosen, so the usual people are notified." : " Only the people marked Notify are alerted; everyone else is not."}
      </p>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Person</th><th className="px-3 py-2">Monitor</th><th className="px-3 py-2">Notify</th></tr></thead>
          <tbody>
            {data.staff.map((s) => (
              <tr key={s.user_id} className="border-t border-slate-100">
                <td className="px-3 py-2"><span className="block font-medium text-slate-900">{s.full_name}</span><span className="block text-xs text-slate-500">{s.role === "admin" ? "Admin" : "Employee"} · {s.email}</span></td>
                <td className="px-3 py-2"><input type="checkbox" className="size-4 rounded border-slate-300" aria-label={`Monitor: ${s.full_name}`} checked={watching(s.user_id)} onChange={() => toggleWatch(s.user_id)} /></td>
                <td className="px-3 py-2"><input type="checkbox" className="size-4 rounded border-slate-300" aria-label={`Notify: ${s.full_name}`} disabled={!watching(s.user_id)} checked={watching(s.user_id) && sel[s.user_id]} onChange={() => toggleNotify(s.user_id)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button size="sm" loading={save.isPending} disabled={saved === now} onClick={() => save.mutate()}>Save</Button>
        {count > 0 && <button type="button" className="text-sm text-slate-600 hover:underline" onClick={() => setSel({})}>Clear everyone</button>}
      </div>
    </>
  );
  if (bare) return <div className="mt-4 border-t border-slate-200 pt-4"><h3 className="mb-2 font-semibold text-slate-900">Monitoring team</h3>{body}</div>;
  return <Card className="p-5"><h2 className="mb-2 font-semibold text-slate-900">Monitoring team</h2>{body}</Card>;
}
