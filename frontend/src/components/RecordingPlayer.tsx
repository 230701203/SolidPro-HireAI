import { useState } from "react";

/** Plays one applicant recording. If the browser cannot load it, say so and why it might be, instead of showing a dead player. */
export default function RecordingPlayer({ id, label }: { id: number; label: string }) {
  const [failed, setFailed] = useState(false);
  const src = `/api/recordings/${id}/file`;
  if (failed) {
    return (
      <span role="alert" className="text-sm text-red-700">
        This recording could not be loaded. You may not have permission to hear it, or the file is missing.{" "}
        <button type="button" className="font-medium underline" onClick={() => setFailed(false)}>Try again</button>
      </span>
    );
  }
  return <audio controls preload="none" src={src} aria-label={label} onError={() => setFailed(true)} />;
}
