import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { OfflineBanner, usePageTitle } from "@/components/PageChrome";

function Title({ path }: { path: string }) { usePageTitle("admin", path); return null; }

describe("page chrome", () => {
  it("names the browser tab after the current section", () => {
    render(<MemoryRouter><Title path="/schedules/4" /></MemoryRouter>);
    expect(document.title).toBe("Test Schedules · Solid HIRE");
    render(<MemoryRouter><Title path="/nowhere" /></MemoryRouter>);
    expect(document.title).toBe("Solid HIRE");
  });

  it("shows an offline bar while the connection is down and hides it when it returns", () => {
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(screen.getByRole("status")).toHaveTextContent(/you are offline/i);
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
