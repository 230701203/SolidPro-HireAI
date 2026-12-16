import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";

function sniffType(b: Uint8Array): string | null {
  const at = (i: number, t: string) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (at(0, "OggS")) return "audio/ogg";
  if (at(4, "ftyp")) return "audio/mp4";
  if (at(0, "RIFF") && at(8, "WAVE")) return "audio/wav";
  return null;
}

function looksLikeAudio(b: Uint8Array): boolean {
  const at = (i: number, t: string) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  return (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) || at(0, "OggS") || at(4, "ftyp") || (at(0, "RIFF") && at(8, "WAVE"));
}

const clock = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** Plays one applicant recording. If the browser cannot load it, ask the server why and say so, instead of showing a dead player. */
export default function RecordingPlayer({ id, label, durationMs }: { id: number; label: string; durationMs?: number | null }) {
  // Listening is logged, so no audio is fetched just to read its length: show the saved length until someone presses play.
  const [started, setStarted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const src = `/api/recordings/${id}/file`;
  // Second chance: download the whole file and play it from memory. This avoids streaming (range requests, proxies, response headers).
  const [local, setLocal] = useState<string | null>(null);
  const triedLocal = useRef(false);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);

  const loadLocally = async () => {
    triedLocal.current = true;
    try {
      const r = await fetch(src, { credentials: "include" });
      if (!r.ok) { await explain(); return; }
      const buf = await r.arrayBuffer();
      const type = sniffType(new Uint8Array(buf.slice(0, 16)));
      if (!type) { await explain(); return; }
      setLocal(URL.createObjectURL(new Blob([buf], { type })));
    } catch { await explain(); }
  };

  const explain = async () => {
    let why = "The browser could not play this audio.";
    try {
      const r = await fetch(src, { credentials: "include", headers: { Range: "bytes=0-63" } });
      if (r.ok) {
        const head = new Uint8Array(await r.arrayBuffer());
        const total = Number(/\/(\d+)$/.exec(r.headers.get("Content-Range") ?? "")?.[1] ?? head.length);
        const ok = looksLikeAudio(head);
        if (total < 1000) why = `The saved file is only ${total} bytes, so almost nothing was recorded.`;
        else if (!ok) why = "The saved file is not valid audio data (it may have been damaged when it was saved).";
        else why = `The file was found (${Math.round(total / 1024)} KB) but this browser cannot play its format. Download it to play in another player, or try Chrome, Edge or Firefox.`;
      }
      else if (r.status === 401) why = "Your session has expired. Sign in again.";
      else if (r.status === 403) why = "You do not have permission to hear this recording.";
      else {
        const body = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
        why = body?.error?.message ?? "The server could not provide this recording.";
      }
    } catch { why = "Cannot reach the server. Check your connection."; }
    setProblem(why);
  };

  if (problem) {
    return (
      <span role="alert" className="text-sm text-red-700">
        This recording could not be played. {problem}{" "}
        <a className="font-medium underline" href={src} download>Download</a>{" "}
        <button type="button" className="font-medium underline" onClick={() => { setProblem(null); setLocal(null); triedLocal.current = false; }}>Try again</button>
      </span>
    );
  }
  if (durationMs && !started) {
    return (
      <button type="button" onClick={() => setStarted(true)} aria-label={`Play ${label}, ${clock(durationMs)}`}
        className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-900 hover:bg-slate-100">
        <Play className="size-4" aria-hidden="true" /> <span className="tabular-nums">0:00 / {clock(durationMs)}</span>
      </button>
    );
  }
  return <audio controls preload={started || local ? "auto" : "none"} src={local ?? src} autoPlay={started || local !== null} aria-label={label}
    onError={() => void (triedLocal.current ? explain() : loadLocally())} />;
}
