import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import MonitoringTeam from "@/components/MonitoringTeam";
import { api } from "@/services/api";

let role = "admin";
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role } }) }));

const data = { watchers: [{ user_id: 2, notify: true }], staff: [
  { user_id: 1, full_name: "Ada Admin", email: "ada@x.com", role: "admin" },
  { user_id: 2, full_name: "Eve Employee", email: "eve@x.com", role: "employee" },
  { user_id: 3, full_name: "Ed Employee", email: "ed@x.com", role: "employee" }] };
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><MonitoringTeam candidateId={9} /></ToastProvider></QueryClientProvider>);
afterEach(() => { vi.restoreAllMocks(); role = "admin"; });

describe("Monitoring team", () => {
  it("lets an admin pick who monitors and who is notified, then saves", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data });
    const put = vi.spyOn(api, "put").mockResolvedValue({ data });
    wrap();
    const eve = await screen.findByRole("checkbox", { name: "Notify: Eve Employee" });
    expect(eve).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Notify: Ed Employee" })).toBeNull();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await userEvent.click(eve); // keep monitoring Eve but stop notifying her
    await userEvent.click(screen.getByRole("button", { name: /1 person selected/ }));
    await userEvent.type(screen.getByLabelText("Search people"), "ed@");
    expect(screen.queryByRole("checkbox", { name: "Monitor: Ada Admin" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "Monitor: Ed Employee" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/applicants/9/watchers", { watchers: [{ user_id: 2, notify: false }, { user_id: 3, notify: true }] }));
  });
  it("is hidden from non-admins", () => {
    role = "employee";
    const get = vi.spyOn(api, "get");
    wrap();
    expect(screen.queryByText("Monitoring team")).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
