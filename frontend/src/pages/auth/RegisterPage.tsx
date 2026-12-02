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

const schema = z
  .object({
    full_name: nameSchema,
    email: emailSchema,
    mobile: z.string().optional().superRefine((v, ctx) => { const p = v ? mobileProblem(v) : null; if (p) ctx.addIssue({ code: "custom", message: p }); }),
    password: z.string().min(1, "Enter a password"),
    confirm: z.string(),
    accept_terms: z.boolean().refine((v) => v, "You must accept the privacy notice"),
  })
  .superRefine((d, ctx) => {
    const bad = passwordChecks(d.password, d.email).find((c) => !c.ok);
    if (bad) ctx.addIssue({ code: "custom", path: ["password"], message: `Password needs: ${bad.label.toLowerCase()}` });
    if (d.password !== d.confirm) ctx.addIssue({ code: "custom", path: ["confirm"], message: "Passwords do not match" });
  });
type Form = z.infer<typeof schema>;

export default function RegisterPage() {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError: setFieldError,
    watch,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<Form>({ resolver: zodResolver(schema), mode: "onChange", defaultValues: { accept_terms: false } });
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
      });
      // The invite is now attached to the new account; keep only where to send them after they sign in.
      if (pending?.token) rememberReferral({ token: null, openingId: pending.openingId }); else clearReferral();
      setDone(data.message);
    } catch (e) {
      const fe = fieldErrors(e);
      Object.entries(fe).forEach(([k, m]) => setFieldError(k as keyof Form, { message: m }));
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
