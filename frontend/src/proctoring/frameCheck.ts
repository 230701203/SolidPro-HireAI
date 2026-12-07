/** Is the camera picture "empty"? A lens covered by tape, a hand or a lid gives a very dark or almost uniform frame. */
export interface FrameStats { mean: number; std: number }

export function frameStats(rgba: Uint8ClampedArray | number[]): FrameStats {
  const n = Math.floor(rgba.length / 4);
  if (!n) return { mean: 0, std: 0 };
  let sum = 0, sumSq = 0;
  for (let i = 0; i < n; i++) {
    const y = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    sum += y; sumSq += y * y;
  }
  const mean = sum / n;
  return { mean, std: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) };
}

export const DARK_MEAN = 20;
export const FLAT_STD = 5;

export function looksCovered({ mean, std }: FrameStats): boolean {
  return mean < DARK_MEAN || std < FLAT_STD;
}
