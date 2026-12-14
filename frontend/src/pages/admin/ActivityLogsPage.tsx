import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Spinner } from "@/components/ui";

const AuditLogsPage = lazy(() => import("@/pages/admin/AuditLogsPage"));
const EmailLogsPage = lazy(() => import("@/pages/admin/EmailLogsPage"));

/** Audit trail and email delivery in one place: two tabs instead of two separate menu items. */
export default function ActivityLogsPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("tab") === "email" ? "email" : "audit";
  const tab = (v: "audit" | "email", label: string) => (
    <button type="button" role="tab" aria-selected={view === v} onClick={() => setParams(v === "email" ? { tab: "email" } : {})}
      className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${view === v ? "border-brand-700 text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{label}</button>
  );
  return (
    <>
      <div role="tablist" aria-label="Activity logs" className="mb-4 flex border-b border-slate-200">{tab("audit", "Audit log")}{tab("email", "Email delivery")}</div>
      <Suspense fallback={<Spinner />}>{view === "email" ? <EmailLogsPage /> : <AuditLogsPage />}</Suspense>
    </>
  );
}
