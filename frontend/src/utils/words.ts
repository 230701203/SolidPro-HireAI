/** Number of words in a text (any run of non-space characters). Matches the server's count. */
export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Cuts a text down to at most `max` words, keeping the original spacing of the words that stay. */
export function limitWords(text: string, max: number): string {
  const parts = text.split(/(\s+)/);
  let words = 0;
  let out = "";
  for (const p of parts) {
    if (p && !/^\s+$/.test(p)) { if (words >= max) break; words++; }
    out += p;
  }
  return words >= max ? out.trimEnd() : out;
}
