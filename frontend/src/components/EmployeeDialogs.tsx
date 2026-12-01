import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/services/api";
import { Alert, Badge, Button, ErrorState, Field, Modal, Spinner, StatusBadge, Textarea, TextInput } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { formatDateTime } from "@/utils/format";
import { PERMISSION_LABELS } from "@/utils/permissions";
import type { EmployeeDetail, Permission } from "@/types";

export type EmployeeDialogKind = "approve" | "reject" | "permissions" | "details";

function PermissionPicker({ all, value, onChange }: { all: Permission[]; value: string[]; onChange: (v: string[]) => void }) {
  const groups = all.reduce<Record<string, Permission[]>>((acc, p) => ((acc[p.category] ??= []).push(p), acc), {});
  const toggle = (code: string) => onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);
  return (
    <div className="space-y-4">
      {Object.entries(groups).map(([cat, perms]) => (
        <fieldset key={cat}>
          <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{cat}</legend>
          <div className="space-y-1.5">
            {perms.map((p) => (
              <label key={p.code} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <input type="checkbox" className="mt-0.5 size-4 rounded border-slate-300" checked={value.includes(p.code)} onChange={() => toggle(p.code)} />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{PERMISSION_LABELS[p.code] ?? p.code}</span>
                  <span className="block text-xs text-slate-500">{p.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function EmployeeDialogBody({ kind, employee, onClose }: { kind: EmployeeDialogKind; employee: EmployeeDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [perms, setPerms] = useState<string[]>(employee.permissions);
  const [department, setDepartment] = useState(employee.department ?? "");
  const [designation, setDesignation] = useState(employee.designation ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: all } = useQuery({
    queryKey: ["permissions"],
    queryFn: async () => (await api.get<Permission[]>("/permissions")).data,
    enabled: kind === "approve" || kind === "permissions",
  });
  const detail = employee;

  const done = (msg: string) => {
    toast.success(msg);
    void qc.invalidateQueries({ queryKey: ["users"] });
    void qc.invalidateQueries({ queryKey: ["employee", employee.id] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    onClose();
  };

  const m = useMutation({
    mutationFn: async () => {
      if (kind === "approve") return api.post(`/employees/${employee.id}/approve`, { permission_codes: perms, department: department || null, designation: designation || null });
      if (kind === "reject") return api.post(`/employees/${employee.id}/reject`, { reason });
      return api.put(`/employees/${employee.id}/permissions`, { permission_codes: perms });
    },
    onSuccess: () => done(kind === "approve" ? `${employee.full_name} approved. They were notified by email.` : kind === "reject" ? `${employee.full_name} rejected.` : "Permissions updated."),
    onError: (e) => setError(errorMessage(e)),
  });

  const titles = { approve: `Approve ${employee.full_name}`, reject: `Reject ${employee.full_name}`, permissions: `Permissions for ${employee.full_name}`, details: employee.full_name };

  const footer =
    kind === "details" ? <Button variant="secondary" onClick={onClose}>Close</Button> : (
      <>
        <Button variant="secondary" onClick={onClose} disabled={m.isPending}>Cancel</Button>
        <Button
          variant={kind === "reject" ? "danger" : "primary"}
          loading={m.isPending}
          disabled={kind === "reject" && reason.trim().length < 3}
          onClick={() => { setError(null); m.mutate(); }}
        >
          {kind === "approve" ? "Approve employee" : kind === "reject" ? "Reject registration" : "Save permissions"}
        </Button>
      </>
    );

  return (
    <Modal open onClose={onClose} title={titles[kind]} footer={footer} wide={kind !== "reject"}>
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {kind === "approve" && (
        <div className="space-y-5">
          <p className="text-sm text-slate-600">{employee.email} verified their company email. Choose what this employee may do. Nothing is granted by default.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Department (optional)" htmlFor="dept"><TextInput id="dept" value={department} onChange={(e) => setDepartment(e.target.value)} maxLength={100} /></Field>
            <Field label="Designation (optional)" htmlFor="desig"><TextInput id="desig" value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={100} /></Field>
          </div>
          {all ? <PermissionPicker all={all} value={perms} onChange={setPerms} /> : <Spinner />}
        </div>
      )}
      {kind === "reject" && (
        <Field required={kind === "reject"} label="Reason (sent to the employee)" htmlFor="reason" hint="At least 3 characters.">
          <Textarea id="reason" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
        </Field>
      )}
      {kind === "permissions" && (all ? <PermissionPicker all={all} value={perms} onChange={setPerms} /> : <Spinner />)}
      {kind === "details" && (
        <div className="space-y-5 text-sm">
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2">
            <dt className="text-slate-500">Email</dt><dd>{detail.email}</dd>
            <dt className="text-slate-500">Mobile</dt><dd>{detail.mobile ?? "—"}</dd>
            <dt className="text-slate-500">Status</dt><dd><StatusBadge status={detail.status} /></dd>
            <dt className="text-slate-500">Department</dt><dd>{detail.department ?? "—"}</dd>
            <dt className="text-slate-500">Designation</dt><dd>{detail.designation ?? "—"}</dd>
            <dt className="text-slate-500">Registered</dt><dd>{formatDateTime(detail.created_at)}</dd>
            <dt className="text-slate-500">Email verified</dt><dd>{formatDateTime(detail.email_verified_at)}</dd>
            <dt className="text-slate-500">Last sign-in</dt><dd>{formatDateTime(detail.last_login_at)}</dd>
            <dt className="text-slate-500">Permissions</dt>
            <dd className="flex flex-wrap gap-1.5">{detail.permissions.length ? detail.permissions.map((p) => <Badge key={p} tone="blue">{PERMISSION_LABELS[p] ?? p}</Badge>) : "None"}</dd>
          </dl>
          <div>
            <h3 className="mb-2 font-semibold text-slate-900">Approval history</h3>
            {detail.approvals.length === 0 ? <p className="text-slate-500">No decisions yet.</p> : (
              <ul className="space-y-2">
                {detail.approvals.map((a, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 px-3 py-2">
                    <div className="flex items-center justify-between"><Badge tone={a.decision === "approved" ? "green" : "red"}>{a.decision === "approved" ? "Approved" : "Rejected"}</Badge><span className="text-xs text-slate-500">{formatDateTime(a.decided_at)} by {a.decided_by_name ?? "unknown"}</span></div>
                    {a.reason && <p className="mt-1 text-slate-600">Reason: {a.reason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Loads the employee first so the dialog starts from their current permissions, department and designation. */
export default function EmployeeDialog({ kind, userId, onClose }: { kind: EmployeeDialogKind; userId: number; onClose: () => void }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["employee", userId],
    queryFn: async () => (await api.get<EmployeeDetail>(`/employees/${userId}`)).data,
    staleTime: 0,
    gcTime: 0,
  });
  if (!data) {
    return (
      <Modal open onClose={onClose} title="Employee" footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
        {error ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : <Spinner />}
      </Modal>
    );
  }
  return <EmployeeDialogBody key={`${kind}-${userId}`} kind={kind} employee={data} onClose={onClose} />;
}
