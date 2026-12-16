import { useLocation } from "react-router-dom";
import MobileInput from "@/components/MobileInput";
import { mobileProblem } from "@/utils/mobile";
import { useRef, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Upload } from "lucide-react";
import { api, errorMessage, fieldErrors } from "@/services/api";
import { Alert, Button, Card, ErrorState, Field, PageHeader, Select, Spinner, Textarea, TextInput } from "@/components/ui";
import TagInput from "@/components/TagInput";
import { useUnsavedChangesGuard } from "@/components/useUnsavedChangesGuard";
import SelectOther from "@/components/SelectOther";
import { COUNTRIES, DEPARTMENTS, INDIAN_STATES, QUALIFICATIONS } from "@/utils/presets";
import ResumeLinks from "@/components/ResumeLinks";
import { useToast } from "@/components/Toast";
import { EXPERIENCE_KIND_LABELS, SKILL_KIND_LABELS } from "@/utils/labels";
import type { ExperienceKind, Profile, Resume, SkillKind } from "@/types";

const url = z.string().refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a full URL starting with http:// or https://");
const hostUrl = (host: string, name: string) => url.refine((v) => { if (v === "" || !/^https?:\/\/\S+$/i.test(v)) return true; try { const h = new URL(v).hostname; return h === host || h.endsWith("." + host); } catch { return false; } }, `Enter your ${name} link (it should be on ${host})`);
const place = (what: string) => z.string().max(100).refine((v) => v.trim() !== "", `Enter your ${what}`).refine((v) => v.trim() === "" || /^[\p{L}][\p{L}\p{M} .'-]+$/u.test(v.trim()), "Use letters, spaces and . ' - only");
const THIS_YEAR = new Date().getFullYear();
const sixteenYearsAgo = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 16); return d.toISOString().slice(0, 10); };
const GRADE_RE = /^(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|cgpa|gpa|\/\s*(?:4|5|10|100))?$/i;
const gradeOk = (g: string) => { const m = GRADE_RE.exec(g.trim()); return !!m && Number(m[1]) <= 100; };
/** 10th and 12th/Diploma are mandatory. They are stored as education rows named "10th", "12th" or "Diploma". */
const schoolEntry = (what: string) => z.object({
  institution: z.string().trim().min(2, `Enter your ${what} school or college`), board: z.string().trim().min(1, "Required"),
  graduation_year: z.string().min(1, "Enter the year of passing").refine((v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1970 && Number(v) <= THIS_YEAR), `Enter a year between 1970 and ${THIS_YEAR}`),
  grade: z.string().trim().min(1, "Enter your grade or percentage").refine((g) => g === "" || gradeOk(g), "Enter a grade such as 8.5 CGPA, 8.5/10 or 72%"),
});
const SCHOOL_DEGREES = ["10th", "12th", "diploma"];
const isSchoolLevel = (degree: string) => SCHOOL_DEGREES.includes(degree.trim().toLowerCase());
const parentName = z.string().trim().max(100).refine((v) => v === "" || /^[\p{L}][\p{L} .'-]+$/u.test(v), "Use letters, spaces and . ' - only");
const schema = z.object({
  mobile: z.string().superRefine((v, ctx) => { const m = v.trim() ? mobileProblem(v) : "Enter your mobile number"; if (m) ctx.addIssue({ code: "custom", message: m }); }),
  tenth: schoolEntry("10th"), twelfth: schoolEntry("12th or diploma"), twelfth_kind: z.enum(["12th", "Diploma"]),
  date_of_birth: z.string().min(1, "Enter your date of birth").refine((v) => v === "" || (v >= "1930-01-01" && v <= sixteenYearsAgo()), "Enter a valid date of birth (you must be at least 16)"),
  address: z.string().trim().min(5, "Enter your address").max(500), city: place("city"), state: place("state"), country: place("country"),
  linkedin_url: hostUrl("linkedin.com", "LinkedIn"), portfolio_url: url, github_url: hostUrl("github.com", "GitHub"), highest_qualification: z.string().trim().min(1, "Choose or enter your highest qualification").max(150),
  father_name: parentName, father_occupation: z.string().trim().max(100), mother_name: parentName, mother_occupation: z.string().trim().max(100),
  family_income: z.string().trim().refine((v) => v === "" || (/^\d{1,11}$/.test(v) && Number(v) <= 10_000_000_000), "Enter the yearly income as a whole number, e.g. 450000"),
  total_experience_years: z.string().trim().min(1, "Enter your total experience (0 if you are a fresher)").refine((v) => v === "" || (!isNaN(Number(v)) && Number(v) >= 0 && Number(v) <= 60), "Enter a number between 0 and 60"),
  education: z.array(z.object({
    degree: z.string().trim().min(2, "Enter the degree"), institution: z.string().trim().min(2, "Enter the institution"),
    department: z.string(), graduation_year: z.string().min(1, "Enter the graduation year").refine((v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1970 && Number(v) <= THIS_YEAR + 6), `Enter a year between 1970 and ${THIS_YEAR + 6}`),
    grade: z.string().refine((g) => { const t = g.trim(); if (!t) return true; const m = /^(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|cgpa|gpa|\/\s*(?:4|5|10|100))?$/i.exec(t); return !!m && Number(m[1]) <= 100; }, "Enter a grade such as 8.5 CGPA, 8.5/10 or 72%"),
  })).min(1, "Add at least one education entry"),
  experience: z.array(z.object({
    kind: z.enum(["job", "internship", "project"]), organization: z.string(), title: z.string().trim().min(2, "Enter a title"),
    start_date: z.string(), end_date: z.string(), description: z.string().max(3000),
  }).refine((x) => !x.start_date || !x.end_date || x.end_date >= x.start_date, { path: ["end_date"], message: "End date cannot be before the start date" })),
  skills_technical: z.array(z.string()).min(1, "Add at least one technical skill"), skills_soft: z.array(z.string()), skills_tool: z.array(z.string()), skills_certification: z.array(z.string()),
});
type Form = z.infer<typeof schema>;
const n = (s: string) => (s.trim() === "" ? null : s.trim());
const KINDS: SkillKind[] = ["technical", "soft", "tool", "certification"];

type Edu = Profile["education"][number];
const eduToForm = (e: Edu) => ({ degree: e.degree, institution: e.institution, department: e.department ?? "", graduation_year: e.graduation_year ? String(e.graduation_year) : "", grade: e.grade ?? "" });
const schoolToForm = (e?: Edu) => ({ institution: e?.institution ?? "", board: e?.department ?? "", graduation_year: e?.graduation_year ? String(e.graduation_year) : "", grade: e?.grade ?? "" });

function toForm(p: Profile): Form {
  const by = (k: SkillKind) => p.skills.filter((s) => s.kind === k).map((s) => s.name);
  return {
    mobile: p.mobile ?? "", date_of_birth: p.date_of_birth ?? "", address: p.address ?? "", city: p.city ?? "", state: p.state ?? "", country: p.country ?? "",
    linkedin_url: p.linkedin_url ?? "", portfolio_url: p.portfolio_url ?? "", github_url: p.github_url ?? "", highest_qualification: p.highest_qualification ?? "",
    total_experience_years: p.total_experience_years != null ? String(p.total_experience_years) : "",
    father_name: p.father_name ?? "", father_occupation: p.father_occupation ?? "", mother_name: p.mother_name ?? "", mother_occupation: p.mother_occupation ?? "",
    family_income: p.family_income != null ? String(p.family_income) : "",
    education: p.education.filter((e) => !isSchoolLevel(e.degree)).map(eduToForm),
    tenth: schoolToForm(p.education.find((e) => e.degree.trim().toLowerCase() === "10th")),
    twelfth: schoolToForm(p.education.find((e) => ["12th", "diploma"].includes(e.degree.trim().toLowerCase()))),
    twelfth_kind: p.education.some((e) => e.degree.trim().toLowerCase() === "diploma") && !p.education.some((e) => e.degree.trim().toLowerCase() === "12th") ? "Diploma" : "12th",
    experience: p.experience.map((x) => ({ kind: x.kind, organization: x.organization ?? "", title: x.title, start_date: x.start_date ?? "", end_date: x.end_date ?? "", description: x.description ?? "" })),
    skills_technical: by("technical"), skills_soft: by("soft"), skills_tool: by("tool"), skills_certification: by("certification"),
  };
}

/** Mirrors the server's completion checks so the bar moves as the form is filled in. */
function liveCompletion(v: Partial<Form> | undefined, resumeCount: number): { completion: number; missing: string[] } {
  const t = (x?: string) => (x ?? "").trim() !== "";
  const school = (e?: { institution?: string; graduation_year?: string }) => !!e && t(e.institution) && t(e.graduation_year);
  const checks: Record<string, boolean> = {
    "Mobile number": t(v?.mobile),
    "City and country": t(v?.city) && t(v?.country),
    "Highest qualification": t(v?.highest_qualification),
    "At least one education entry": (v?.education ?? []).some((e) => t(e?.degree) && t(e?.institution)),
    "10th details": school(v?.tenth),
    "12th or diploma details": school(v?.twelfth),
    "At least one technical skill": (v?.skills_technical ?? []).length > 0,
    "Total experience (0 for freshers)": t(v?.total_experience_years),
    "LinkedIn, GitHub or portfolio link": t(v?.linkedin_url) || t(v?.github_url) || t(v?.portfolio_url),
    "Work, internship or project entry": (v?.experience ?? []).some((x) => t(x?.title)),
    "Uploaded resume": resumeCount > 0,
  };
  const missing = Object.keys(checks).filter((k) => !checks[k]);
  return { completion: Math.round((100 * (Object.keys(checks).length - missing.length)) / Object.keys(checks).length), missing };
}

const MAX_MB = 5;
const OK_EXT = [".pdf", ".docx"];

function ResumeUpload({ resumes }: { resumes: Resume[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const up = useMutation({
    mutationFn: async (f: File) => { const fd = new FormData(); fd.append("file", f); return (await api.post<Resume>("/applicants/resumes", fd)).data; },
    onSuccess: () => { toast.success("Resume uploaded."); void qc.invalidateQueries({ queryKey: ["my-profile"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: (e) => setErr(errorMessage(e)),
  });
  const pick = (f?: File) => {
    setErr(null);
    if (!f) return;
    if (!OK_EXT.some((x) => f.name.toLowerCase().endsWith(x))) return setErr("Upload a PDF or DOCX file.");
    if (f.size > MAX_MB * 1024 * 1024) return setErr(`The file is larger than ${MAX_MB} MB.`);
    up.mutate(f);
  };
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Resume</h2>
        <Button variant="secondary" size="sm" loading={up.isPending} onClick={() => input.current?.click()}><Upload className="size-4" /> Upload {resumes.length ? "new version" : "resume"}</Button>
        <input ref={input} type="file" aria-label="Resume file" accept=".pdf,.docx" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <p className="text-xs text-slate-500">PDF or DOCX, up to {MAX_MB} MB. Scanned (image-only) PDFs are not supported yet. Older versions are kept, and applications keep the version you applied with.</p>
      {err && <Alert kind="error">{err}</Alert>}
      {resumes.length === 0 ? <p className="text-sm text-slate-500">No resume uploaded yet. You need one to apply.</p> : <div className="space-y-2">{resumes.map((r) => <ResumeLinks key={r.id} resume={r} />)}</div>}
    </Card>
  );
}

export default function ProfileEditPage() {
  const welcome = (useLocation().state as { welcome?: boolean } | null)?.welcome === true;
  const qc = useQueryClient();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);
  const { data: p, isLoading, error, refetch } = useQuery({ queryKey: ["my-profile"], queryFn: async () => (await api.get<Profile>("/applicants/profile")).data });
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: p ? toForm(p) : undefined, values: p ? toForm(p) : undefined });
  const { register, control, handleSubmit, setError, formState: { errors, isSubmitting, isDirty } } = form;
  const saveRef = useRef<() => Promise<boolean>>(async () => true);
  const guard = useUnsavedChangesGuard(isDirty, () => saveRef.current());
  const edu = useFieldArray({ control, name: "education" });
  const exp = useFieldArray({ control, name: "experience" });
  const country = useWatch({ control, name: "country" }) ?? "";
  const kind = useWatch({ control, name: "twelfth_kind" });
  const watched = useWatch({ control }) as Partial<Form>;

  if (isLoading) return <Spinner variant="page" />;
  if (error || !p) return <Card><ErrorState message={errorMessage(error)} onRetry={() => void refetch()} /></Card>;

  const live = liveCompletion(watched, p.resumes.length);

  const onSubmit = async (v: Form): Promise<boolean> => {
    setServerError(null);
    const skills = KINDS.flatMap((k) => v[`skills_${k}` as const].map((name) => ({ name, kind: k })));
    try {
      await api.put("/applicants/profile", {
        mobile: n(v.mobile), date_of_birth: n(v.date_of_birth), address: n(v.address), city: n(v.city), state: n(v.state), country: n(v.country),
        linkedin_url: n(v.linkedin_url), portfolio_url: n(v.portfolio_url), github_url: n(v.github_url), highest_qualification: n(v.highest_qualification),
        total_experience_years: v.total_experience_years === "" ? null : Number(v.total_experience_years),
        father_name: n(v.father_name), father_occupation: n(v.father_occupation), mother_name: n(v.mother_name), mother_occupation: n(v.mother_occupation),
        family_income: v.family_income === "" ? null : Number(v.family_income),
        education: [
          ...v.education.map((e) => ({ degree: e.degree, institution: e.institution, department: n(e.department), graduation_year: e.graduation_year ? Number(e.graduation_year) : null, grade: n(e.grade) })),
          { degree: v.twelfth_kind, institution: v.twelfth.institution.trim(), department: v.twelfth.board.trim(), graduation_year: Number(v.twelfth.graduation_year), grade: v.twelfth.grade.trim() },
          { degree: "10th", institution: v.tenth.institution.trim(), department: v.tenth.board.trim(), graduation_year: Number(v.tenth.graduation_year), grade: v.tenth.grade.trim() },
        ],
        experience: v.experience.map((x) => ({ kind: x.kind, organization: n(x.organization), title: x.title, start_date: n(x.start_date), end_date: n(x.end_date), description: n(x.description) })),
        skills,
      });
      toast.success("Profile saved.");
      void qc.invalidateQueries({ queryKey: ["my-profile"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      return true;
    } catch (e) {
      Object.entries(fieldErrors(e)).forEach(([k, m]) => { try { setError(k as keyof Form, { message: m }); } catch { /* nested server path */ } });
      setServerError(errorMessage(e));
      return false;
    }
  };
  saveRef.current = async () => { let ok = false; await handleSubmit(async (v) => { ok = await onSubmit(v); })(); return ok; };

  return (
    <>
      {guard}
      <PageHeader title="My profile" description="Keep this up to date. Recruiters see it when you apply." />
      {welcome && <div className="mb-4"><Alert kind="info"><strong>Welcome!</strong> Your email is verified. Please add your mobile number and education details (degree, 10th and 12th or diploma) to finish setting up. You will need them to apply.</Alert></div>}
      <Card className="mb-6 p-5">
        <div className="flex items-center justify-between text-sm"><span className="font-medium text-slate-900">Profile completion</span><span className="tabular-nums">{live.completion}%</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={live.completion} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion"><div className="h-full bg-brand-600" style={{ width: `${live.completion}%` }} /></div>
        {live.missing.length > 0 && <p className="mt-2 text-xs text-slate-500">Still to add: {live.missing.join(", ")}</p>}
      </Card>
      <div className="space-y-6">
        <ResumeUpload resumes={p.resumes} />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
          {serverError && <Alert kind="error">{serverError}</Alert>}
          <Card className="space-y-4 p-5">
            <h2 className="font-semibold text-slate-900">Personal details</h2>
            <p className="text-xs text-slate-500">Your name and email are managed under Account &amp; password.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field required label="Mobile number" htmlFor="mobile" error={errors.mobile?.message}><Controller control={control} name="mobile" render={({ field }) => <MobileInput id="mobile" value={field.value} onChange={field.onChange} invalid={!!errors.mobile} />} /></Field>
              <Field required label="Date of birth" htmlFor="date_of_birth" error={errors.date_of_birth?.message}><TextInput id="date_of_birth" type="date" min="1930-01-01" max={sixteenYearsAgo()} invalid={!!errors.date_of_birth} {...register("date_of_birth")} /></Field>
              <Field required label="Highest qualification" htmlFor="highest_qualification"><Controller control={control} name="highest_qualification" render={({ field }) => <SelectOther id="highest_qualification" value={field.value} onChange={field.onChange} options={QUALIFICATIONS} otherPlaceholder="e.g. B.Arch" />} /></Field>
              <Field required label="City" htmlFor="city" error={errors.city?.message}><TextInput id="city" maxLength={100} invalid={!!errors.city} {...register("city")} /></Field>
              <Field required label="State" htmlFor="state" error={errors.state?.message}>{country.trim() === "India" ? <Controller control={control} name="state" render={({ field }) => <SelectOther id="state" value={field.value} onChange={field.onChange} options={INDIAN_STATES} otherLabel="Other (type your own)" otherPlaceholder="State or union territory" invalid={!!errors.state} maxLength={100} />} /> : <TextInput id="state" maxLength={100} invalid={!!errors.state} {...register("state")} />}</Field>
              <Field required label="Country" htmlFor="country" error={errors.country?.message}><Controller control={control} name="country" render={({ field }) => <SelectOther id="country" value={field.value} onChange={field.onChange} options={COUNTRIES} otherPlaceholder="Country name" invalid={!!errors.country} maxLength={100} />} /></Field>
              <Field required label="Total experience (years)" htmlFor="total_experience_years" error={errors.total_experience_years?.message}><TextInput id="total_experience_years" inputMode="decimal" maxLength={4} placeholder="0 if fresher" invalid={!!errors.total_experience_years} {...register("total_experience_years")} /></Field>
            </div>
            <Field required label="Address" htmlFor="address" error={errors.address?.message}><Textarea id="address" rows={2} {...register("address")} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="LinkedIn" htmlFor="linkedin_url" error={errors.linkedin_url?.message}><TextInput id="linkedin_url" placeholder="https://www.linkedin.com/in/your-name" invalid={!!errors.linkedin_url} {...register("linkedin_url")} /></Field>
              <Field label="Portfolio" htmlFor="portfolio_url" error={errors.portfolio_url?.message}><TextInput id="portfolio_url" placeholder="https://" {...register("portfolio_url")} /></Field>
              <Field label="GitHub" htmlFor="github_url" error={errors.github_url?.message}><TextInput id="github_url" placeholder="https://github.com/your-name" invalid={!!errors.github_url} {...register("github_url")} /></Field>
            </div>
          </Card>
          <Card className="space-y-4 p-5">
            <h2 className="font-semibold text-slate-900">Family details</h2>
            <p className="text-xs text-slate-500">Optional. Shared only with the recruitment team.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Father's name" htmlFor="father_name" error={errors.father_name?.message}><TextInput id="father_name" maxLength={100} invalid={!!errors.father_name} {...register("father_name")} /></Field>
              <Field label="Father's occupation" htmlFor="father_occupation" error={errors.father_occupation?.message}><TextInput id="father_occupation" maxLength={100} {...register("father_occupation")} /></Field>
              <Field label="Mother's name" htmlFor="mother_name" error={errors.mother_name?.message}><TextInput id="mother_name" maxLength={100} invalid={!!errors.mother_name} {...register("mother_name")} /></Field>
              <Field label="Mother's occupation" htmlFor="mother_occupation" error={errors.mother_occupation?.message}><TextInput id="mother_occupation" maxLength={100} {...register("mother_occupation")} /></Field>
              <Field label="Annual family income (₹)" htmlFor="family_income" error={errors.family_income?.message}><TextInput id="family_income" inputMode="numeric" maxLength={11} placeholder="e.g. 450000" invalid={!!errors.family_income} {...register("family_income")} /></Field>
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <div><h2 className="font-semibold text-slate-900">School-level details</h2><p className="text-xs text-slate-500">Required: your 10th, and your 12th or Diploma.</p></div>
            {(["tenth", "twelfth"] as const).map((k) => {
              const diploma = k === "twelfth" && kind === "Diploma";
              const e = errors[k];
              return (
                <div key={k} className="space-y-3 rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-sm font-medium text-slate-800">{k === "tenth" ? "10th" : "12th or Diploma"}</h3>
                    {k === "twelfth" && (
                      <div role="radiogroup" aria-label="12th or Diploma" className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs">
                        {(["12th", "Diploma"] as const).map((o) => (
                          <label key={o} className={`relative cursor-pointer rounded-md px-2.5 py-1 ${kind === o ? "bg-brand-600 text-white" : "text-slate-600"}`}>
                            <input type="radio" value={o} className="sr-only" {...register("twelfth_kind")} />{o}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field required label={k === "tenth" || !diploma ? "School" : "College"} htmlFor={`${k}-institution`} error={e?.institution?.message}><TextInput id={`${k}-institution`} maxLength={150} invalid={!!e?.institution} {...register(`${k}.institution`)} /></Field>
                    <Field required label={diploma ? "Branch / department" : "Board"} htmlFor={`${k}-board`} error={e?.board?.message}><TextInput id={`${k}-board`} maxLength={150} placeholder={diploma ? "e.g. Mechanical" : "e.g. State Board, CBSE, ICSE"} invalid={!!e?.board} {...register(`${k}.board`)} /></Field>
                    <Field required label="Year of passing" htmlFor={`${k}-year`} error={e?.graduation_year?.message}><TextInput id={`${k}-year`} inputMode="numeric" maxLength={4} placeholder="e.g. 2020" invalid={!!e?.graduation_year} {...register(`${k}.graduation_year`)} /></Field>
                    <Field required label="CGPA / percentage" htmlFor={`${k}-grade`} error={e?.grade?.message}><TextInput id={`${k}-grade`} maxLength={12} placeholder="e.g. 8.5 CGPA or 72%" invalid={!!e?.grade} {...register(`${k}.grade`)} /></Field>
                  </div>
                </div>
              );
            })}
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">Degree and other qualifications</h2><Button type="button" variant="secondary" size="sm" onClick={() => edu.append({ degree: "", institution: "", department: "", graduation_year: "", grade: "" })}><Plus className="size-4" /> Add education</Button></div>
            {edu.fields.length === 0 && <p className={`text-sm ${errors.education?.message || errors.education?.root?.message ? "text-red-600" : "text-slate-500"}`} role={errors.education ? "alert" : undefined}>{errors.education?.message || errors.education?.root?.message || "Add at least one education entry (required)."}</p>}
            {edu.fields.map((f, i) => (
              <div key={f.id} className="space-y-3 rounded-lg border border-slate-200 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field required label="Degree" htmlFor={`edu-degree-${i}`} error={errors.education?.[i]?.degree?.message}><Controller control={control} name={`education.${i}.degree`} render={({ field }) => <SelectOther id={`edu-degree-${i}`} value={field.value} onChange={field.onChange} options={QUALIFICATIONS.filter((q) => q !== "Diploma")} otherPlaceholder="Degree name" invalid={!!errors.education?.[i]?.degree} />} /></Field>
                  <Field required label="Institution" htmlFor={`edu-inst-${i}`} error={errors.education?.[i]?.institution?.message}><TextInput id={`edu-inst-${i}`} {...register(`education.${i}.institution`)} /></Field>
                  <Field label="Department / branch" htmlFor={`edu-dept-${i}`}><Controller control={control} name={`education.${i}.department`} render={({ field }) => <SelectOther id={`edu-dept-${i}`} value={field.value} onChange={field.onChange} options={DEPARTMENTS} otherPlaceholder="Department or branch" />} /></Field>
                  <Field required label="Graduation year" htmlFor={`edu-year-${i}`} error={errors.education?.[i]?.graduation_year?.message}><TextInput id={`edu-year-${i}`} inputMode="numeric" maxLength={4} placeholder="e.g. 2024" invalid={!!errors.education?.[i]?.graduation_year} {...register(`education.${i}.graduation_year`)} /></Field>
                  <Field label="Grade / CGPA" htmlFor={`edu-grade-${i}`} error={errors.education?.[i]?.grade?.message}><TextInput id={`edu-grade-${i}`} maxLength={12} placeholder="e.g. 8.5 CGPA or 72%" invalid={!!errors.education?.[i]?.grade} {...register(`education.${i}.grade`)} /></Field>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => edu.remove(i)}><Trash2 className="size-4" /> Remove</Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">Experience, internships and projects</h2><Button type="button" variant="secondary" size="sm" onClick={() => exp.append({ kind: "job", organization: "", title: "", start_date: "", end_date: "", description: "" })}><Plus className="size-4" /> Add entry</Button></div>
            {exp.fields.length === 0 && <p className="text-sm text-slate-500">Optional, but it helps recruiters.</p>}
            {exp.fields.map((f, i) => (
              <div key={f.id} className="space-y-3 rounded-lg border border-slate-200 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Type" htmlFor={`exp-kind-${i}`}><Select id={`exp-kind-${i}`} {...register(`experience.${i}.kind`)}>{(Object.keys(EXPERIENCE_KIND_LABELS) as ExperienceKind[]).map((k) => <option key={k} value={k}>{EXPERIENCE_KIND_LABELS[k]}</option>)}</Select></Field>
                  <Field required label="Title / role" htmlFor={`exp-title-${i}`} error={errors.experience?.[i]?.title?.message}><TextInput id={`exp-title-${i}`} {...register(`experience.${i}.title`)} /></Field>
                  <Field label="Organization" htmlFor={`exp-org-${i}`}><TextInput id={`exp-org-${i}`} {...register(`experience.${i}.organization`)} /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Start" htmlFor={`exp-start-${i}`}><TextInput id={`exp-start-${i}`} type="date" {...register(`experience.${i}.start_date`)} /></Field>
                    <Field label="End" htmlFor={`exp-end-${i}`} error={errors.experience?.[i]?.end_date?.message}><TextInput id={`exp-end-${i}`} type="date" invalid={!!errors.experience?.[i]?.end_date} {...register(`experience.${i}.end_date`)} /></Field>
                  </div>
                </div>
                <Field label="Description" htmlFor={`exp-desc-${i}`}><Textarea id={`exp-desc-${i}`} rows={3} {...register(`experience.${i}.description`)} /></Field>
                <Button type="button" variant="ghost" size="sm" onClick={() => exp.remove(i)}><Trash2 className="size-4" /> Remove</Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold text-slate-900">Skills</h2>
            {KINDS.map((k) => (
              <Field key={k} required={k === "technical"} label={SKILL_KIND_LABELS[k]} htmlFor={`skills_${k}`} hint="Type and press Enter." error={k === "technical" ? errors.skills_technical?.message : undefined}>
                <Controller control={control} name={`skills_${k}` as const} render={({ field }) => <TagInput id={`skills_${k}`} value={field.value ?? []} onChange={field.onChange} />} />
              </Field>
            ))}
          </Card>
          <div className="flex justify-end"><Button type="submit" loading={isSubmitting}>Save profile</Button></div>
        </form>
      </div>
    </>
  );
}
