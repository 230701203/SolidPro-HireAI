import { useState } from "react";
import { Download } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { Button } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/Toast";

/** Admin-only (button reads "Download applicant data as PDF"): downloads the applicant's profile and current resume as one PDF. Renders nothing for other roles. */
export default function DownloadApplicantPdf({ candidateId, name }: { candidateId: number; name: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (user?.role !== "admin") return null;
  const download = async () => {
    setBusy(true);
    try {
      const res = await api.get(`/applicants/${candidateId}/pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "applicant"}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return <Button variant="secondary" size="sm" loading={busy} onClick={() => void download()}><Download className="size-4" /> Download applicant data as PDF</Button>;
}
