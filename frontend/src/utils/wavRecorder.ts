/**
 * Records the microphone as a plain 16 kHz mono WAV file.
 *
 * Why not MediaRecorder's own output? Its WebM/Ogg/MP4 files have no length in the header, differ by browser, and some
 * players (or an admin's browser) refuse them. WAV plays everywhere, shows its duration, can be seeked, and speech-to-text
 * services accept it. 16 kHz mono 16-bit is ~32 KB per second, which is small for a short spoken answer.
 *
 * It mimics the small part of MediaRecorder the test pages use (start, stop, ondataavailable, onstop, mimeType).
 */
export const WAV_RATE = 16000;

type AudioCtor = typeof AudioContext;
const audioCtor = (): AudioCtor | undefined =>
  typeof window === "undefined" ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext);

export function canRecordWav(): boolean { return !!audioCtor(); }

/** Float samples at `from` Hz -> 16-bit mono PCM at WAV_RATE (averaging each window, which also low-passes). */
export function toPcm16(samples: Float32Array, from: number): Int16Array {
  const ratio = from / WAV_RATE;
  const n = Math.max(0, Math.floor(samples.length / ratio));
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.min(samples.length, Math.floor((i + 1) * ratio)));
    let sum = 0; for (let j = a; j < b; j++) sum += samples[j];
    const v = Math.max(-1, Math.min(1, sum / (b - a)));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

export function wavBytes(pcm: Int16Array): ArrayBuffer {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, WAV_RATE, true); v.setUint32(28, WAV_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return buf;
}

export class WavRecorder {
  mimeType = "audio/wav";
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private ctx: AudioContext | null = null;
  private node: ScriptProcessorNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private parts: Float32Array[] = [];

  constructor(private stream: MediaStream) {}

  start() {
    const Ctx = audioCtor();
    if (!Ctx) { this.onerror?.(); return; }
    try {
      this.ctx = new Ctx();
      void this.ctx.resume?.();
      this.src = this.ctx.createMediaStreamSource(this.stream);
      this.node = this.ctx.createScriptProcessor(4096, 1, 1);
      this.node.onaudioprocess = (e) => { this.parts.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
      const mute = this.ctx.createGain(); mute.gain.value = 0; // the processor must be connected to run; nothing is played back
      this.src.connect(this.node); this.node.connect(mute); mute.connect(this.ctx.destination);
      this.state = "recording";
    } catch { this.onerror?.(); }
  }

  stop() {
    if (this.state !== "recording") return;
    this.state = "inactive";
    const rate = this.ctx?.sampleRate ?? WAV_RATE;
    try { this.node && (this.node.onaudioprocess = null); this.src?.disconnect(); this.node?.disconnect(); void this.ctx?.close?.().catch(() => undefined); } catch { /* already closed */ }
    const total = this.parts.reduce((n, p) => n + p.length, 0);
    const all = new Float32Array(total); let at = 0;
    for (const p of this.parts) { all.set(p, at); at += p.length; }
    this.parts = [];
    this.ondataavailable?.({ data: new Blob([wavBytes(toPcm16(all, rate))], { type: "audio/wav" }) });
    this.onstop?.();
  }
}
