import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, MapPin } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Alert, Button, Spinner } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { api, errorMessage } from "@/services/api";
import { formatDate, formatDateTime } from "@/utils/format";
import { EMPLOYMENT_LABELS, WORK_MODE_LABELS } from "@/utils/labels";
import { clearReferral, rememberReferral } from "@/utils/referral";
import type { ReferralPublic } from "@/types";

/** Public page opened from an invite link (/refer/:token). Works signed in or out. */
export default function ReferralLandingPage() {
  const { token = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["referral-public", token],
    queryFn: async () => (await api.get<ReferralPublic>(`/referrals/public/${encodeURIComponent(token)}`)).data,
    retry: false,
  });

  // Remember a usable link so registering or signing in later still attributes the referral.
  useEffect(() => {
    if (data?.state === "valid" && !user) rememberReferral({ token, openingId: data.opening?.id ?? null });
  }, [data, token, user]);

  const o = data?.opening ?? null;
  const who = data?.referrer_name ?? "A SolidPro colleague";
  const footer = <>Already registered? <Link to="/login" className="font-medium text-brand-700 hover:underline">Sign in</Link></>;

  if (isLoading) return <AuthLayout title="Opening your invitation"><Spinner /></AuthLayout>;
  if (error || !data) return <AuthLayout title="Invitation unavailable"><Alert kind="error">{errorMessage(error)}</Alert></AuthLayout>;

  const bad: Record<string, string> = {
    invalid: "This invite link is not valid. Please check that you copied the whole link.",
    revoked: "This invite was cancelled by the person who sent it.",
    claimed: "This invite link has already been used.",
    expired: `This invite link expired${data.expires_at ? ` on ${formatDateTime(data.expires_at)}` : ""}. Ask ${who} to send you a new one.`,
  };
  if (data.state !== "valid") {
    return (
      <AuthLayout title="Invitation unavailable" footer={footer}>
        <Alert kind="warning">{bad[data.state]}</Alert>
        <p className="mt-4 text-sm text-slate-600">You can still create an account and browse the open positions yourself.</p>
        <Link to="/register" className="mt-3 inline-block font-medium text-brand-700 hover:underline">Create an account</Link>
      </AuthLayout>
    );
  }

  const useLink = async () => {
    setClaiming(true); setClaimError(null);
    try {
      await api.post("/referrals/claim", { token });
      clearReferral();
      navigate(o ? `/jobs/${o.id}` : "/jobs", { replace: true });
    } catch (e) { setClaimError(errorMessage(e)); } finally { setClaiming(false); }
  };

  return (
    <AuthLayout title={o ? "You're invited to apply" : "You're invited to join SolidPro"} subtitle={`${who} thinks you would be a great fit${data.invitee_name ? `, ${data.invitee_name}` : ""}.`} footer={user ? undefined : footer}>
      {data.note && <blockquote className="mb-4 rounded-lg border-l-4 border-brand-600 bg-slate-50 p-3 text-sm text-slate-700">“{data.note}” <span className="block text-xs text-slate-500">- {who}</span></blockquote>}
      {o && (
        <div className="mb-5 rounded-xl border border-slate-200 p-4">
          <p className="flex items-center gap-2 font-semibold text-slate-900"><Briefcase className="size-4 text-brand-600" aria-hidden /> {o.title}</p>
          <p className="mt-1 text-xs text-slate-500">{o.category_name} · {EMPLOYMENT_LABELS[o.employment_type as keyof typeof EMPLOYMENT_LABELS] ?? o.employment_type} · {WORK_MODE_LABELS[o.work_mode as keyof typeof WORK_MODE_LABELS] ?? o.work_mode}</p>
          {o.location && <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin className="size-3.5" aria-hidden /> {o.location}</p>}
          <p className="mt-3 line-clamp-5 whitespace-pre-line text-sm text-slate-700">{o.description}</p>
          {o.deadline && <p className="mt-2 text-xs text-slate-500">Apply by {formatDate(o.deadline)}</p>}
          {data.opening_closed && <div className="mt-3"><Alert kind="warning">This position is no longer accepting applications.</Alert></div>}
        </div>
      )}
      {claimError && <div className="mb-3"><Alert kind="error">{claimError}</Alert></div>}
      {!user ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="flex-1" onClick={() => navigate("/register")}>Create an account</Button>
          <Button className="flex-1" variant="secondary" onClick={() => navigate("/login", { state: { from: `/refer/${token}` } })}>Sign in</Button>
        </div>
      ) : user.role === "applicant" ? (
        <Button className="w-full" loading={claiming} onClick={() => void useLink()}>{o ? "View position & continue" : "Browse open positions"}</Button>
      ) : (
        <Alert kind="info">You are signed in with a staff account. Open this link with a candidate account to use it.</Alert>
      )}
      <p className="mt-4 text-xs text-slate-500">This link works for one person and expires 3 days after it was created{data.expires_at ? ` (${formatDateTime(data.expires_at)})` : ""}.</p>
    </AuthLayout>
  );
}
