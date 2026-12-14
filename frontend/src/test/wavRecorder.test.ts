import { describe, expect, it } from "vitest";
import { WAV_RATE, toPcm16, wavBytes } from "@/utils/wavRecorder";

describe("wav recorder", () => {
  it("resamples to 16 kHz and keeps the loudness", () => {
    const tone = new Float32Array(48000).fill(0.5); // one second at 48 kHz
    const pcm = toPcm16(tone, 48000);
    expect(pcm.length).toBe(WAV_RATE);
    expect(pcm[100]).toBeGreaterThan(16000);
    expect(toPcm16(new Float32Array([2, -2]), WAV_RATE)).toEqual(new Int16Array([32767, -32768])); // clipped, not wrapped
  });

  it("writes a header every player accepts, with the real length", () => {
    const b = wavBytes(new Int16Array(16000));
    const v = new DataView(b); const s = (o: number, n: number) => String.fromCharCode(...new Uint8Array(b, o, n));
    expect([s(0, 4), s(8, 4), s(12, 4), s(36, 4)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(v.getUint32(4, true)).toBe(b.byteLength - 8);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint32(40, true)).toBe(32000); // one second of 16-bit samples
    expect(b.byteLength).toBe(44 + 32000);
  });
});
