/** Browser speech and recording helpers shared by the real test and the mock test. */

export function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
  return true;
}

/** A recorder format this browser can really produce (Safari makes mp4, Firefox ogg, Chrome webm); the server accepts all three. */
export function recorderType(): string | undefined {
  const want = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return typeof MediaRecorder.isTypeSupported === "function" ? want.find((t) => MediaRecorder.isTypeSupported(t)) : undefined;
}

/** Plain-language reason a microphone could not be opened, with what to do about it. */
export function micProblem(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found. Plug one in (or turn it on in your system settings), then try again.";
  if (name === "NotReadableError" || name === "AbortError") return "Your microphone could not be started. It may be in use by another app (a call or recorder). Close it and try again.";
  return "Microphone access was blocked. Click the lock icon in your browser's address bar, allow the microphone, then try again.";
}
