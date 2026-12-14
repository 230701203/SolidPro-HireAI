import { Badge, Card } from "@/components/ui";
import type { MonitoringSummary } from "@/types";

/** What the candidate's browser reported during the test (tab switches, reloads, camera ...). Context for a reviewer only. */
export default function MonitoringCard({ m }: { m: MonitoringSummary }) {
  const tiles: [string, number][] = [
    ["Tab switches", m.tab_switches], ["Page reloads", m.reloads], ["Camera turned off", m.camera_off], ["Camera blocked", m.camera_denied], ["Copy / paste", m.copy_paste],
    ["Connection drops", m.offline], ["Full-screen exits", m.fullscreen_exits], ["Microphone problems", m.mic_problems], ["Face check events", m.face_events], ["Camera covered", m.camera_covered],
  ];
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Monitoring summary</h2>
        {m.flagged ? <Badge tone="amber">Needs a closer look</Badge> : <Badge tone="green">Nothing unusual</Badge>}
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([label, n]) => (
          <div key={label} className="rounded-lg border border-slate-200 px-3 py-2">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className={`text-lg font-semibold ${n > 0 ? "text-slate-900" : "text-slate-400"}`}>{n}</dd>
          </div>
        ))}
      </dl>
      {m.flag_reasons.length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-5 text-sm text-amber-800">{m.flag_reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      <p className="mt-3 text-xs text-slate-500">Reported by the candidate's browser, so it is context only. A flag asks a reviewer to look; it never fails, rejects or changes a score automatically. Connection and accessibility problems are common.</p>
    </Card>
  );
}
