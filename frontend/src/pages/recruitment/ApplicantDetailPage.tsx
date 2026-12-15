import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Download } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/services/api";
import { Button, Card, ErrorState, PageHeader, Spinner } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/Toast";
import ProfileView from "@/components/ProfileView";
import type { Profile } from "@/types";

export default function ApplicantDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const downloadPdf = async (name: string) => {
    setBusy(true);
    try {
      const res = await api.get(`/applicants/${id}/pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "applicant"}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["applicant", id], queryFn: async () => (await api.get<Profile>(`/applicants/${id}`)).data });
  if (isLoading) return <Spinner variant="page" />;
  if (error || !data) return <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card>;
  return (
    <>
      <PageHeader title={data.full_name} description="Applicant profile (read-only)" actions={<div className="flex items-center gap-3">{user?.role === "admin" && <Button variant="secondary" size="sm" loading={busy} onClick={() => void downloadPdf(data.full_name)}><Download className="size-4" /> Download PDF</Button>}<Link to="/applications?view=applicants" className="text-sm text-brand-700 hover:underline">← All applicants</Link></div>} />
      <ProfileView p={data} />
    </>
  );
}
