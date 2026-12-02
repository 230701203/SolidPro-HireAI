import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Mail, Share2 } from "lucide-react";
import { api, errorMessage, fieldErrors } from "@/services/api";
import { Alert, Button, Field, Modal, TextInput, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { emailProblem } from "@/utils/validation";
import { formatDateTime } from "@/utils/format";
import { REFERRAL_VALID_DAYS } from "@/utils/referral";
import type { ReferralCreated } from "@/types";

/**
 * Share an open position (or a general invite when `openingId` is null) with someone.
 * Create a link to copy/share anywhere, or also send it by email. Links expire after 3 days.
 */
export default function ShareDialog({ openingId, openingTitle, onClose }: { openingId: number | null; openingTitle?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<ReferralCreated | null>(null);
  const [copied, setCopied] = useState(false);

  const emailTrim = email.trim();
  const emailErr = emailTrim ? emailProblem(emailTrim) : null;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const create = useMutation({
    mutationFn: async () => (await api.post<ReferralCreated>("/referrals", { opening_id: openingId, email: emailTrim || null, name: name.trim() || null, note: note.trim() || null })).data,
    onSuccess: (d) => { setCreated(d); void qc.invalidateQueries({ queryKey: ["referrals"] }); },
    onError: (e) => { setErr(errorMessage(e)); setErrs(fieldErrors(e)); },
  });

  const submit = () => {
    setTouched(true); setErr(null); setErrs({});
    if (emailErr) return;
    create.mutate();
  };

  const copy = async () => {
    if (!created) return;
    try { await navigator.clipboard.writeText(created.link); setCopied(true); toast.success("Link copied"); setTimeout(() => setCopied(false), 2000); }
    catch { toast.error("Could not copy automatically. Select the link and copy it."); }
  };

  const title = openingId ? "Share this position" : "Invite someone to apply";
  return (
    <Modal open onClose={onClose} title={title}
      footer={created
        ? <><Button variant="secondary" onClick={() => { setCreated(null); setName(""); setEmail(""); setNote(""); setTouched(false); setCopied(false); }}>Invite someone else</Button><Button onClick={onClose}>Done</Button></>
        : <><Button variant="secondary" onClick={onClose} disabled={create.isPending}>Cancel</Button><Button loading={create.isPending} onClick={submit}>{emailTrim ? <><Mail className="size-4" /> Send invite &amp; create link</> : <><Share2 className="size-4" /> Create link</>}</Button></>}>
      <div className="space-y-4">
        {openingTitle && <p className="text-sm text-slate-600">Position: <strong className="text-slate-900">{openingTitle}</strong></p>}
        {!openingId && <p className="text-sm text-slate-600">A general invite lets the person register and then browse every open position.</p>}
        <Alert kind="warning">Each invite link expires <strong>{REFERRAL_VALID_DAYS} days</strong> after you create it and can be used by one person. After that you must create a new link.</Alert>
        {err && <Alert kind="error">{err}</Alert>}
        {created ? (
          <div className="space-y-3">
            <Alert kind="success">{created.emailed ? `Invite emailed to ${emailTrim}. You can also share the link yourself.` : "Link created. Copy it and send it however you like."}</Alert>
            <div>
              <label htmlFor="ref-link" className="mb-1.5 block text-sm font-medium text-slate-700">Invite link</label>
              <div className="flex gap-2">
                <input id="ref-link" readOnly value={created.link} onFocus={(e) => e.currentTarget.select()} className="block w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900" />
                <Button type="button" variant="secondary" onClick={() => void copy()} aria-label="Copy link">{copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}</Button>
                {canShare && <Button type="button" variant="secondary" onClick={() => void navigator.share({ title: "SolidPro opportunity", text: openingTitle ? `I think you'd be a good fit for ${openingTitle} at SolidPro.` : "I think you'd be a good fit at SolidPro.", url: created.link }).catch(() => undefined)}><Share2 className="size-4" /> Share…</Button>}
              </div>
              <p className="mt-1 text-xs text-slate-500">Expires {formatDateTime(created.expires_at)}.</p>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-600">Leave the email empty to just get a link, or enter an email to send the invitation as well.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Their name" htmlFor="ref-name" error={errs.name}><TextInput id="ref-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Their email" htmlFor="ref-email" error={(touched && emailErr) || errs.email || undefined}><TextInput id="ref-email" type="email" maxLength={254} invalid={touched && !!emailErr} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            </div>
            <Field label="Personal note (optional)" htmlFor="ref-note" hint="Shown in the email and to the recruiters reviewing the application." error={errs.note}>
              <Textarea id="ref-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
