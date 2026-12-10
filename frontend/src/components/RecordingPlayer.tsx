import { useState } from "react";

function looksLikeAudio(b: Uint8Array): boolean {
  const at = (i: number, t: string) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  return (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) || at(0, "OggS") || at(4, "ftyp") || (at(0, "RIFF") && at(8, "WAVE"));
}

/** Plays one applicant recording. If the browser cannot load it, ask the server why and say so, instead of showing a dead player. */
export default function RecordingPlayer({ id, label }: { id: number; label: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const src = `/api/recordings/${id}/file`;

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
        <button type="button" className="font-medium underline" onClick={() => setProblem(null)}>Try again</button>
      </span>
    );
  }
  return <audio controls preload="none" src={src} aria-label={label} onError={() => void explain()} />;
}
