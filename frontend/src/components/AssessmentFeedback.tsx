import { useState } from "react";
import { Star } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { Button, Card, Textarea } from "@/components/ui";

/** Two taps after a test: how was it (1 to 5 stars) and, if you like, a few words. Shown once, on the "submitted" screen. */
export default function AssessmentFeedback({ attemptId }: { attemptId: number }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "skipped">("idle");
  const [err, setErr] = useState<string | null>(null);

  if (state === "done") return <Card className="mt-4 p-4 text-sm text-slate-700"><p role="status">Thank you for your feedback. It helps us improve the assessment.</p></Card>;
  if (state === "skipped") return null;
  const send = async () => {
    setState("sending"); setErr(null);
    try { await api.post(`/attempts/${attemptId}/feedback`, { rating, comment: comment.trim() || null }); setState("done"); }
    catch (e) {
      const code = (e as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code;
      if (code === "already_given") setState("done"); else { setErr(errorMessage(e)); setState("idle"); }
    }
  };
  const labels = ["Very poor", "Poor", "Okay", "Good", "Excellent"];
  return (
    <Card className="mt-4 p-4">
      <h2 className="text-sm font-semibold text-slate-900">How was this assessment?</h2>
      <p className="mt-0.5 text-xs text-slate-500">Optional. Tell us about the questions, the instructions or any technical problems. It does not affect your result.</p>
      <div className="mt-3 flex items-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" role="radio" aria-checked={rating === i} aria-label={`${i} star${i === 1 ? "" : "s"}: ${labels[i - 1]}`}
            onClick={() => setRating(i)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(0)} className="rounded p-0.5">
            <Star className={`size-7 transition-colors ${i <= (hover || rating) ? "fill-amber-400 text-amber-500" : "text-slate-300"}`} aria-hidden />
          </button>
        ))}
        {(hover || rating) > 0 && <span className="ml-2 text-sm text-slate-600">{labels[(hover || rating) - 1]}</span>}
      </div>
      {rating > 0 && <Textarea aria-label="Comment (optional)" className="mt-3" rows={3} maxLength={500} placeholder="Anything we should know? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />}
      {err && <p className="mt-2 text-sm text-red-700" role="alert">{err}</p>}
      <div className="mt-3 flex gap-2">
        <Button size="sm" disabled={rating === 0} loading={state === "sending"} onClick={() => void send()}>Send feedback</Button>
        <Button size="sm" variant="secondary" onClick={() => setState("skipped")}>Skip</Button>
      </div>
    </Card>
  );
}
