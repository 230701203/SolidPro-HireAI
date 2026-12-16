import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import ProfileEditPage from "@/pages/applicant/ProfileEditPage";
import { api } from "@/services/api";

const profile = {
  candidate_id: 1, user_id: 3, full_name: "Dev Applicant", email: "dev@example.com", mobile: null, date_of_birth: null, address: null, city: "Chennai",
  state: null, country: null, linkedin_url: null, portfolio_url: null, github_url: null, highest_qualification: null, total_experience_years: null,
  education: [], experience: [], skills: [{ id: 1, name: "AutoCAD", kind: "technical" }], resumes: [], completion: 40, missing: ["Highest qualification"],
};

beforeEach(() => vi.restoreAllMocks());

describe("Applicant profile page", () => {
  it("renders with saved skills instead of crashing", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: profile });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><ToastProvider><ProfileEditPage /></ToastProvider></MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("My profile")).toBeInTheDocument();
    expect(await screen.findByText("AutoCAD")).toBeInTheDocument();
  });
});

const degree = { id: 1, degree: "B.E.", institution: "REC", department: "CSE", graduation_year: 2024, grade: "8.5 CGPA" };
const school = (id: number, d: string, dept = "State Board") => ({ id, degree: d, institution: "St Mary", department: dept, graduation_year: d === "10th" ? 2020 : 2022, grade: "90%" });
const full = (education: unknown[]) => ({
  ...profile, mobile: "+91 9876543210", date_of_birth: "2000-01-01", address: "12 Anna Salai", state: "Tamil Nadu", country: "India", highest_qualification: "B.E.", total_experience_years: 0,
  linkedin_url: "https://www.linkedin.com/in/dev", education, completion: 80, missing: [],
});
function open(data: unknown) {
  vi.spyOn(api, "get").mockResolvedValue({ data });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ToastProvider><ProfileEditPage /></ToastProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("School-level details on the profile (existing accounts)", () => {
  it("shows empty, required 10th and 12th boxes for an account that only has a degree, and will not save without them", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    open(full([degree]));
    expect(await screen.findByText("School-level details")).toBeInTheDocument();
    expect(screen.getByLabelText(/^School/, { selector: "#tenth-institution" })).toHaveValue("");
    await userEvent.click(screen.getAllByRole("button", { name: /^Save/ })[0]);
    expect((await screen.findAllByText(/Enter your 10th school or college|Enter your 12th or diploma school or college/)).length).toBe(2);
    expect(put).not.toHaveBeenCalled();
  });

  it("is prefilled from registration, and saves the 10th and the Diploma as their own entries", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    open(full([degree, school(2, "10th"), school(3, "Diploma", "Mechanical")]));
    expect(await screen.findByDisplayValue("Mechanical")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "12th or Diploma" })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: /^Save/ })[0]);
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const edu = (put.mock.calls[0][1] as { education: { degree: string; department: string }[] }).education;
    expect(edu.map((e) => e.degree).sort()).toEqual(["10th", "B.E.", "Diploma"]);
    expect(edu.find((e) => e.degree === "Diploma")?.department).toBe("Mechanical");
  });
});


describe("Mobile number on the profile (asked for after sign-up)", () => {
  it("is required, and is sent with the profile", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    open({ ...full([degree, school(2, "10th"), school(3, "12th")]), mobile: null });
    await userEvent.click((await screen.findAllByRole("button", { name: /^Save/ }))[0]);
    expect(await screen.findByText("Enter your mobile number")).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Mobile number"), "9876543210");
    await userEvent.click(screen.getAllByRole("button", { name: /^Save/ })[0]);
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0][1]).toMatchObject({ mobile: "+91 9876543210" });
  });
});

describe("Family details on the profile", () => {
  it("saves parents' names, occupations and family income, and they are optional", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    open(full([degree, school(2, "10th"), school(3, "12th")]));
    await userEvent.type(await screen.findByLabelText("Father's name"), "Rajan Kumar");
    await userEvent.type(screen.getByLabelText("Father's occupation"), "Engineer");
    await userEvent.type(screen.getByLabelText("Mother's name"), "Meena K.");
    await userEvent.type(screen.getByLabelText("Annual family income (₹)"), "450000");
    await userEvent.click(screen.getAllByRole("button", { name: /^Save/ })[0]);
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0][1]).toMatchObject({ father_name: "Rajan Kumar", father_occupation: "Engineer", mother_name: "Meena K.", mother_occupation: null, family_income: 450000 });
  });
  it("rejects a non-numeric income", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    open(full([degree, school(2, "10th"), school(3, "12th")]));
    await userEvent.type(await screen.findByLabelText("Annual family income (₹)"), "4.5 lakh");
    await userEvent.click(screen.getAllByRole("button", { name: /^Save/ })[0]);
    expect(await screen.findByText(/whole number/)).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
  });
});

describe("Profile completion bar", () => {
  it("moves as the form is filled in, without saving", async () => {
    open({ ...full([degree, school(2, "10th"), school(3, "12th")]), mobile: null, completion: 50, missing: ["Mobile number"] });
    const bar = await screen.findByRole("progressbar", { name: "Profile completion" });
    const before = Number(bar.getAttribute("aria-valuenow"));
    await userEvent.type(screen.getByLabelText("Mobile number"), "9876543210");
    await waitFor(() => expect(Number(screen.getByRole("progressbar", { name: "Profile completion" }).getAttribute("aria-valuenow"))).toBeGreaterThan(before));
  });
});
