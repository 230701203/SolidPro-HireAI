import { ShieldCheck } from "lucide-react";

/** What the applicant must read and accept before a test. One place, so the wording matches wherever it is shown. */
export function instructionItems(o: { questions: number; minutes: number }): string[] {
  return [
    `The test has ${o.questions} question${o.questions === 1 ? "" : "s"} and lasts ${o.minutes} minutes. The timer starts when you press Start and cannot be paused.`,
    "Your camera must stay on for the whole test, and the test will not start until your face is clearly visible (not covered, and only you in view). A small preview of it is shown at the top of the screen. No video is recorded. The test saves still pictures from your camera (at the start, about every 90 seconds, and when your face is not clearly visible) so the reviewers can confirm who took the test.",
    "If your camera turns off, the questions are hidden until you turn it back on. The timer keeps running.",
    "Tab switching is monitored. Every time you leave the test tab it is counted at the top of the screen and shown to the reviewers. It does not fail your test automatically, so please stay on this page.",
    "Copy, cut, paste and the right-click menu are turned off during the test.",
    "Avoid refreshing the page. Your answers are saved as you go, and if you do refresh you can resume from My tests.",
    "When the time is up your answers are submitted automatically. You can also submit earlier. Answers cannot be changed after submitting.",
    "Make sure your internet connection is stable. If it drops, your answers are kept and saved when it returns.",
    "If anything goes wrong, contact the recruitment team for help. All the best!",
  ];
}

export default function TestInstructions({ questions, minutes, compact = false, hideTitle = false }: { questions: number; minutes: number; compact?: boolean; hideTitle?: boolean }) {
  const items = instructionItems({ questions, minutes });
  return (
    <section aria-label="Important instructions">
      {!hideTitle && <h2 className="flex items-center gap-2 text-sm font-semibold text-red-700"><ShieldCheck className="size-4" aria-hidden /> Important instructions</h2>}
      <ul className={`mt-2 list-disc space-y-1.5 pl-5 text-slate-700 ${compact ? "text-xs" : "text-sm"}`}>
        {items.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </section>
  );
}
