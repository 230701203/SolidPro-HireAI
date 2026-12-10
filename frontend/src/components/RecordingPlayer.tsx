import { useState } from "react";

/** Plays one applicant recording. If the browser cannot load it, ask the server why and say so, instead of showing a dead player. */
export default function RecordingPlayer({ id, label }: { id: number; label: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const src = `/api/recordings/${id}/file`;

  const explain = async () => {
    let why = "The browser could not play this audio.";
    try {
      const r = await fetch(src, { credentials: "include", headers: { Range: "bytes=0-0" } });
      if (r.ok) why = "The file was found but this browser cannot play its format. Try Chrome, Edge or Firefox.";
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
        <button type="button" className="font-medium underline" onClick={() => setProblem(null)}>Try again</button>
      </span>
    );
  }
  return <audio controls preload="none" src={src} aria-label={label} onError={() => void explain()} />;
}
