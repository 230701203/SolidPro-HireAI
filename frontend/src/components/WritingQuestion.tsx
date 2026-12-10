import { countWords, limitWords } from "@/utils/words";

interface Props {
  topic: string;
  kind: string | null;
  value: string;
  min: number;
  max: number;
  onChange: (text: string) => void;
}

/** The essay / email box: shows the topic and a live word count, and stops at the maximum number of words. */
export default function WritingQuestion({ topic, kind, value, min, max, onChange }: Props) {
  const words = countWords(value);
  const state = words === 0 ? "empty" : words < min ? "short" : words > max ? "long" : "ok";
  const tone = state === "ok" ? "text-emerald-700" : state === "short" ? "text-amber-700" : "text-slate-600";
  const isEmail = kind === "email";
  return (
    <div className="mt-2">
      <span className="inline-block rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">{isEmail ? "Email writing" : "Essay writing"}</span>
      <h2 className="mt-2 whitespace-pre-wrap text-lg text-slate-900">{topic}</h2>
      <p className="mt-1 text-sm text-slate-600">
        {isEmail ? "Write the email in your own words. Include a subject line and a greeting." : "Write your answer in your own words."} Use between <strong>{min}</strong> and <strong>{max}</strong> words.
      </p>
      <label htmlFor="writing-answer" className="sr-only">Your {isEmail ? "email" : "essay"}</label>
      <textarea
        id="writing-answer"
        value={value}
        onChange={(e) => onChange(limitWords(e.target.value, max))}
        rows={10}
        spellCheck
        autoComplete="off"
        placeholder={isEmail ? "Subject: …\n\nDear …," : "Start typing here…"}
        className="mt-3 w-full select-text rounded-lg border border-slate-300 p-3 text-sm leading-relaxed focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
      />
      <p className={`mt-1 text-sm font-medium tabular-nums ${tone}`} role="status" aria-live="polite" data-testid="word-count">
        {words} / {max} words
        {state === "short" && ` · ${min - words} more needed`}
        {state === "ok" && words >= max && " · limit reached"}
        {state === "ok" && words < max && " · good length"}
      </p>
    </div>
  );
}
