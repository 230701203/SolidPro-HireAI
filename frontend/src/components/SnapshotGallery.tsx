import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { api } from "@/services/api";
import { Button, Card, Modal } from "@/components/ui";
import { formatDateTime, humanize } from "@/utils/format";
import type { SnapshotItem } from "@/types";

const REASON: Record<string, string> = { start: "At the start", periodic: "During the test", no_face: "No face seen", multiple_faces: "More than one face", camera_covered: "Camera covered" };

/** Camera pictures taken during the test, for staff who may review it. Each viewing session is logged by the server. */
export default function SnapshotGallery({ scheduleId }: { scheduleId: number }) {
  const { data } = useQuery({ queryKey: ["snapshots", scheduleId], queryFn: async () => (await api.get<SnapshotItem[]>(`/schedules/${scheduleId}/snapshots`)).data });
  const [open, setOpen] = useState<SnapshotItem | null>(null);
  if (!Array.isArray(data) || data.length === 0) return null;
  const flagged = data.filter((s) => s.reason !== "start" && s.reason !== "periodic").length;
  return (
    <Card className="mb-6 p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Camera className="size-4" aria-hidden /> Pictures taken during the test</h2>
      <p className="mt-1 text-xs text-slate-500">{data.length} picture{data.length === 1 ? "" : "s"}{flagged > 0 ? `, ${flagged} taken when a face problem was flagged` : ""}. Use them to confirm who sat the test. Viewing is logged. They are never a reason to reject someone automatically.</p>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {data.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => setOpen(s)} className="group block w-full text-left">
              <img src={`/api/snapshots/${s.id}/file`} alt={`${REASON[s.reason] ?? humanize(s.reason)}, ${formatDateTime(s.created_at)}`} loading="lazy" className={`aspect-[4/3] w-full rounded-lg border object-cover ${s.reason === "start" || s.reason === "periodic" ? "border-slate-200" : "border-amber-400"}`} />
              <span className="mt-1 block text-xs text-slate-600">{REASON[s.reason] ?? humanize(s.reason)}</span>
              <span className="block text-[11px] text-slate-500">{formatDateTime(s.created_at)}</span>
            </button>
          </li>
        ))}
      </ul>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${REASON[open.reason] ?? humanize(open.reason)} · ${formatDateTime(open.created_at)}` : ""} footer={<Button variant="secondary" onClick={() => setOpen(null)}>Close</Button>}>
        {open && <img src={`/api/snapshots/${open.id}/file`} alt="Camera picture, enlarged" className="w-full rounded-lg" />}
      </Modal>
    </Card>
  );
}
