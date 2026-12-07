import { useState } from "react";
import { Link } from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { MailCheck } from "lucide-react";
import AuthLayout from "@/layouts/AuthLayout";
import { Alert, Button, Field, PasswordInput, TextInput } from "@/components/ui";
import { api, errorMessage, fieldErrors } from "@/services/api";
import { CharCount, LiveHint, PasswordChecklist } from "@/components/LiveChecks";
import { mobileProblem } from "@/utils/mobile";
import MobileInput from "@/components/MobileInput";
import { clearReferral, readReferral, rememberReferral } from "@/utils/referral";
import { LIMITS, emailProblem, emailSchema, nameProblem, nameSchema, passwordChecks } from "@/utils/validation";

const THIS_YEAR = new Date().getFullYear();
const GRADE = /^(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|cgpa|gpa|\/\s*(?:4|5|10|100))?$/i;
/** Education asked at sign-up: [form-field prefix, what the person sees]. Mandatory for candidates; the server decides who is a candidate. */
const EDU_KEYS = ["degree", "tenth", "twelfth"] as const;
const EDU_PARTS = ["name", "institution", "board", "year", "grade"] as const;
const EMPTY_EDUCATION = Object.fromEntries(EDU_KEYS.flatMap((k) => EDU_PARTS.map((p) => [`${k}_${p}`, ""]))) as Record<string, string>;
const eduField = (k: (typeof EDU_KEYS)[number], p: (typeof EDU_PARTS)[number]) => `${k}_${p}` as keyof Form;

const schema = z
  .object({
    full_name: nameSchema,
    email: emailSchema,
    mobile: z.string().optional().superRefine((v, ctx) => { const p = v ? mobileProblem(v) : null; if (p) ctx.addIssue({ code: "custom", message: p }); }),
    password: z.string().min(1, "Enter a password"),
    confirm: z.string(),
    accept_terms: z.boolean().refine((v) => v, "You must accept the privacy notice"),
    twelfth_kind: z.enum(["12th", "Diploma"]),
    ...Object.fromEntries(EDU_KEYS.flatMap((k) => EDU_PARTS.map((p) => [`${k}_${p}`, z.string().trim().max(150)]))) as Record<`${(typeof EDU_KEYS)[number]}_${(typeof EDU_PARTS)[number]}`, z.ZodString>,
  })
  .superRefine((d, ctx) => {
    // Education is all-or-nothing: once any of it is started every box is needed. (Candidates must give it; the server enforces that.)
    const anyEdu = EDU_KEYS.some((k) => EDU_PARTS.some((p) => (d[`${k}_${p}`] ?? "").trim() !== ""));
    if (anyEdu) {
      for (const k of EDU_KEYS) for (const p of EDU_PARTS) {
        if (k !== "degree" && p === "name") continue; // 10th and 12th have no degree name
        const v = (d[`${k}_${p}`] ?? "").trim();
        const path = `${k}_${p}`;
        if (!v) { ctx.addIssue({ code: "custom", path: [path], message: "Required" }); continue; }
        if (p === "year" && !(/^\d{4}$/.test(v) && Number(v) >= 1970 && Number(v) <= THIS_YEAR + 6)) ctx.addIssue({ code: "custom", path: [path], message: `Enter a year between 1970 and ${THIS_YEAR + 6}` });
        if (p === "grade" && !(GRADE.exec(v) && Number(GRADE.exec(v)![1]) <= 100)) ctx.addIssue({ code: "custom", path: [path], message: "Enter a grade such as 8.5 CGPA, 8.5/10 or 72%" });
      }
    }
    const bad = passwordChecks(d.password, d.email).find((c) => !c.ok);
    if (bad) ctx.addIssue({ code: "custom", path: ["password"], message: `Password needs: ${bad.label.toLowerCase()}` });
    if (d.password !== d.confirm) ctx.addIssue({ code: "custom", path: ["confirm"], message: "Passwords do not match" });
  });
type Form = z.infer<typeof schema>;

function educationPayload(v: Form) {
  const any = EDU_KEYS.some((k) => EDU_PARTS.some((p) => (v[`${k}_${p}`] ?? "").trim() !== ""));
  if (!any) return undefined; // company-email accounts may skip it; the server requires it for candidates
  const entry = (k: (typeof EDU_KEYS)[number], degree: string) => ({
    degree, institution: v[`${k}_institution`].trim(), department: v[`${k}_board`].trim(), graduation_year: Number(v[`${k}_year`]), grade: v[`${k}_grade`].trim(),
  });
  return { degree: entry("degree", v.degree_name.trim()), tenth: entry("tenth", "10th"), twelfth: entry("twelfth", v.twelfth_kind), twelfth_kind: v.twelfth_kind };
}

const EDU_SECTIONS = [{ key: "degree", title: "Your degree" }, { key: "tenth", title: "10th" }, { key: "twelfth", title: "12th or Diploma" }] as const;

export default function RegisterPage() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    getValues,
    watch,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<Form>({ resolver: zodResolver(schema), mode: "onChange", defaultValues: { accept_terms: false, twelfth_kind: "12th", ...EMPTY_EDUCATION } });
  const nameValue = watch("full_name") ?? "";
  const emailValue = watch("email") ?? "";
  const pwValue = watch("password") ?? "";
  const confirmValue = watch("confirm") ?? "";

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      const pending = readReferral();
      const { data } = await api.post<{ message: string }>("/auth/register", {
        referral_token: pending?.token ?? undefined,
        full_name: v.full_name,
        email: v.email,
        mobile: v.mobile || null,
        password: v.password,
        accept_terms: v.accept_terms,
        education: educationPayload(v),
      });
      // The invite is now attached to the new account; keep only where to send them after they sign in.
      if (pending?.token) rememberReferral({ token: null, openingId: pending.openingId }); else clearReferral();
      setDone(data.message);
    } catch (e) {
      const fe = fieldErrors(e);
      Object.entries(fe).forEach(([k, m]) => {
        if (k === "education") { // nothing was entered: mark every empty box
          EDU_KEYS.forEach((g) => EDU_PARTS.forEach((p) => { if ((g !== "degree" && p === "name") || (getValues(eduField(g, p)) as string)) return; setFieldError(eduField(g, p), { message: "Required" }); }));
        } else setFieldError(k as keyof Form, { message: m });
      });
      setError(errorMessage(e));
    }
  };

  if (done) {
    return (
      <AuthLayout title="Check your email" footer={<Link to="/login" className="font-medium text-brand-700 hover:underline">Back to sign in</Link>}>
        <div className="flex flex-col items-center gap-3 text-center">
          <MailCheck className="size-10 text-brand-600" aria-hidden />
          <p className="text-sm text-slate-600">{done}</p>
          <p className="text-xs text-slate-500">The link expires in 24 hours. Check your spam folder if you do not see it.</p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Candidates register with a personal email. SolidPro employees use their company email and need administrator approval."
      footer={<>Already registered? <Link to="/login" className="font-medium text-brand-700 hover:underline">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        <Field required label="Full name" htmlFor="full_name" error={errors.full_name?.message}>
          <TextInput id="full_name" autoComplete="name" maxLength={LIMITS.nameMax} invalid={!!errors.full_name} {...register("full_name")} />
          <div className="flex justify-between gap-2">
            <div>{!errors.full_name && <LiveHint value={nameValue} problem={nameProblem(nameValue)} okText="Looks good" />}</div>
            <CharCount value={nameValue} max={LIMITS.nameMax} />
          </div>
        </Field>
        <Field required label="Email address" htmlFor="email" error={errors.email?.message}>
          <TextInput id="email" type="email" autoComplete="email" maxLength={LIMITS.emailMax} invalid={!!errors.email} {...register("email")} />
          {!errors.email && <LiveHint value={emailValue} problem={emailProblem(emailValue)} okText="Email format looks good" />}
        </Field>
        <Field label="Mobile number" htmlFor="mobile" error={errors.mobile?.message} hint="Required for applicants. Optional for company email accounts.">
          <Controller control={control} name="mobile" render={({ field }) => <MobileInput id="mobile" value={field.value ?? ""} onChange={field.onChange} invalid={!!errors.mobile} />} />
        </Field>
        <Field required label="Password" htmlFor="password" error={isSubmitted ? errors.password?.message : undefined}>
          <PasswordInput id="password" autoComplete="new-password" maxLength={LIMITS.passwordMax} aria-describedby="pw-rules" invalid={!!errors.password && pwValue.length > 0} {...register("password")} />
          <div id="pw-rules"><PasswordChecklist checks={passwordChecks(pwValue, emailValue)} password={pwValue} /></div>
          <div className="mt-1 text-right"><CharCount value={pwValue} max={LIMITS.passwordMax} /></div>
        </Field>
        <Field required label="Confirm password" htmlFor="confirm" error={confirmValue ? errors.confirm?.message : undefined}>
          <PasswordInput id="confirm" autoComplete="new-password" maxLength={LIMITS.passwordMax} invalid={!!errors.confirm && confirmValue.length > 0} {...register("confirm")} />
          {confirmValue && confirmValue === pwValue && <p role="status" className="mt-1 text-xs text-emerald-700">Passwords match</p>}
        </Field>
        <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-semibold text-slate-900">Education details</legend>
          <p className="-mt-1 text-xs text-slate-500">Required for candidates: your degree, 10th and 12th (or diploma). Company-email accounts can leave this blank.</p>
          {EDU_SECTIONS.map(({ key, title }) => {
            const diploma = key === "twelfth" && watch("twelfth_kind") === "Diploma";
            const label = (p: (typeof EDU_PARTS)[number]) => ({ name: "Degree", institution: key === "degree" ? "College / university" : diploma ? "College" : "School", board: key === "degree" || diploma ? "Branch / department" : "Board", year: "Year of passing", grade: "CGPA / percentage" })[p];
            return (
              <div key={key} className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-sm font-medium text-slate-800">{key === "twelfth" ? "12th or Diploma" : title}</h3>
                  {key === "twelfth" && (
                    <div role="radiogroup" aria-label="12th or Diploma" className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs">
                      {(["12th", "Diploma"] as const).map((o) => (
                        <label key={o} className={`relative cursor-pointer rounded-md px-2.5 py-1 ${watch("twelfth_kind") === o ? "bg-brand-600 text-white" : "text-slate-600"}`}>
                          <input type="radio" value={o} className="sr-only" {...register("twelfth_kind")} />{o}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {EDU_PARTS.filter((p) => key === "degree" || p !== "name").map((p) => {
                    const f = eduField(key, p);
                    return (
                      <Field key={f} required label={label(p)} htmlFor={f} error={errors[f]?.message as string | undefined}>
                        <TextInput id={f} maxLength={p === "year" ? 4 : 150} inputMode={p === "year" ? "numeric" : undefined} placeholder={p === "name" ? "e.g. B.E., B.Tech, B.Sc" : p === "grade" ? "e.g. 8.5 CGPA or 72%" : undefined} invalid={!!errors[f]} {...register(f)} />
                      </Field>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </fieldset>
        <div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 size-4 rounded border-slate-300" {...register("accept_terms")} />
            <span>I consent to SolidPro processing my personal data, including AI-assisted resume analysis and assessment recording, for recruitment purposes.</span>
          </label>
          {errors.accept_terms && <p role="alert" className="mt-1 text-xs text-red-600">{errors.accept_terms.message}</p>}
        </div>
        <Button type="submit" loading={isSubmitting} className="w-full">Create account</Button>
      </form>
    </AuthLayout>
  );
}
