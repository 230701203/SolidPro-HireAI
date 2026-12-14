import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useResetPage, useUrlPage, useUrlState } from "@/hooks/useUrlState";

function Demo() {
  const [q, setQ] = useUrlState("q");
  const [page, setPage] = useUrlPage();
  useResetPage(setPage, [q]);
  const loc = useLocation();
  return <div>
    <input aria-label="q" value={q} onChange={(e) => setQ(e.target.value)} />
    <button onClick={() => setPage(page + 1)}>more</button>
    <span data-testid="page">{page}</span><span data-testid="url">{loc.search}</span>
  </div>;
}

describe("useUrlState", () => {
  it("reads filters and page from the address, writes changes back, and resets the page when a filter changes", async () => {
    render(<MemoryRouter initialEntries={["/?q=ann&page=3"]}><Demo /></MemoryRouter>);
    expect(screen.getByLabelText("q")).toHaveValue("ann");
    expect(screen.getByTestId("page")).toHaveTextContent("3"); // a shared link keeps its page
    await userEvent.click(screen.getByText("more"));
    expect(screen.getByTestId("url")).toHaveTextContent("page=4");
    await userEvent.type(screen.getByLabelText("q"), "x");
    expect(screen.getByTestId("url").textContent).toContain("q=annx");
    expect(screen.getByTestId("page")).toHaveTextContent("1");
    expect(screen.getByTestId("url").textContent).not.toContain("page=");
    await act(async () => { await userEvent.clear(screen.getByLabelText("q")); });
    expect(screen.getByTestId("url").textContent).not.toContain("q=");
  });
});
