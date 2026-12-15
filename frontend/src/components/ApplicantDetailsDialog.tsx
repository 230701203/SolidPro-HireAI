import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/services/api";
import { Button, ErrorState, Modal, Spinner } from "@/components/ui";
import ProfileView from "@/components/ProfileView";
import MonitoringTeam from "@/components/MonitoringTeam";
import DownloadApplicantPdf from "@/components/DownloadApplicantPdf";
import type { Profile } from "@/types";

/** An applicant's full profile, opened from User management without leaving that page. */
export default function ApplicantDetailsDialog({ userId, name, onClose }: { userId: number; name: string; onClose: () => void }) {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["applicant-by-user", userId], queryFn: async () => (await api.get<Profile>(`/applicants/by-user/${userId}`)).data });
  return (
    <Modal open wide onClose={onClose} title={name}
      footer={<>{data && <DownloadApplicantPdf candidateId={data.candidate_id} name={data.full_name} />}<Button variant="secondary" onClick={onClose}>Close</Button></>}>
      {isLoading ? <Spinner /> : error || !data ? <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /> : <><ProfileView p={data} /><MonitoringTeam candidateId={data.candidate_id} bare /></>}
    </Modal>
  );
}
