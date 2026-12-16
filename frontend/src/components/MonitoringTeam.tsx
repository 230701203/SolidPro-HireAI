import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/services/api";
import { Button, Card, ErrorState, Spinner } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/Toast";
import type { WatchersData } from "@/types";

/** Admin-only. Pick who monitors this applicant and, separately, who is notified about them. Renders nothing for other roles. */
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
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const dropdown = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!dropdown.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open]);
  if (!isAdmin) return null;

  const watching = (id: number) => id in sel;
  const needle = filter.trim().toLowerCase();
  const staff = data?.staff ?? [];
  const shown = staff.filter((s) => `${s.full_name} ${s.email}`.toLowerCase().includes(needle));
  const chosen = staff.filter((s) => watching(s.user_id));
  const selectShown = () => setSel((s) => ({ ...Object.fromEntries(shown.map((p) => [p.user_id, true])), ...s }));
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
      <div ref={dropdown} onKeyDown={(e) => { if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}>
        <button type="button" aria-expanded={open} onClick={() => { setOpen((v) => !v); setFilter(""); }}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900">
          <span>{count === 0 ? "Select people" : `${count} ${count === 1 ? "person" : "people"} selected`}</span>
          <ChevronDown className={`size-4 shrink-0 text-slate-500 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {open && (
          <div className="mt-1 rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-2">
              <input autoFocus aria-label="Search people" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search by name or email"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
              {shown.some((s) => !watching(s.user_id)) && <button type="button" className="mt-1 text-xs text-slate-600 hover:underline" onClick={selectShown}>Select all shown</button>}
            </div>
            <ul className="max-h-56 overflow-y-auto">
              {shown.map((s) => (
                <li key={s.user_id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                    <input type="checkbox" className="size-4 rounded border-slate-300" aria-label={`Monitor: ${s.full_name}`} checked={watching(s.user_id)} onChange={() => toggleWatch(s.user_id)} />
                    <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{s.full_name}</span><span className="block truncate text-xs text-slate-500">{s.role === "admin" ? "Admin" : "Employee"} · {s.email}</span></span>
                  </label>
                </li>
              ))}
              {shown.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">No one found.</li>}
            </ul>
          </div>
        )}
      </div>
      {chosen.length > 0 && (
        <ul className="mt-2 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {chosen.map((s) => (
            <li key={s.user_id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{s.full_name}</span>
              <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" className="size-4 rounded border-slate-300" aria-label={`Notify: ${s.full_name}`} checked={!!sel[s.user_id]} onChange={() => toggleNotify(s.user_id)} />Notify</label>
              <button type="button" aria-label={`Remove: ${s.full_name}`} className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => toggleWatch(s.user_id)}><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-3">
        <Button size="sm" loading={save.isPending} disabled={saved === now} onClick={() => save.mutate()}>Save</Button>
        {count > 0 && <button type="button" className="text-sm text-slate-600 hover:underline" onClick={() => setSel({})}>Clear everyone</button>}
      </div>
    </>
  );
  if (bare) return <div className="mt-4 border-t border-slate-200 pt-4"><h3 className="mb-2 font-semibold text-slate-900">Monitoring team</h3>{body}</div>;
  return <Card className="p-5"><h2 className="mb-2 font-semibold text-slate-900">Monitoring team</h2>{body}</Card>;
}
