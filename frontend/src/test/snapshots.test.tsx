import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import SnapshotGallery from "@/components/SnapshotGallery";
import { api } from "@/services/api";

const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SnapshotGallery scheduleId={4} /></QueryClientProvider>);

describe("SnapshotGallery", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the pictures, marks flagged ones, and opens one larger", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue({ data: [
      { id: 1, reason: "start", size_bytes: 10, created_at: "2026-12-09T10:00:00Z" },
      { id: 2, reason: "no_face", size_bytes: 10, created_at: "2026-12-09T10:05:00Z" },
    ] } as never);
    wrap();
    expect(await screen.findByText(/2 pictures, 1 taken when a face problem was flagged/)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("/schedules/4/snapshots");
    const imgs = screen.getAllByRole("img");
    expect(imgs[0]).toHaveAttribute("src", "/api/snapshots/1/file");
    await userEvent.click(screen.getByText("No face seen"));
    expect(await screen.findByAltText("Camera picture, enlarged")).toHaveAttribute("src", "/api/snapshots/2/file");
  });

  it("renders nothing when there are no pictures", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ data: [] } as never);
    const { container } = wrap();
    await new Promise((r) => setTimeout(r, 30));
    expect(container).toBeEmptyDOMElement();
  });
});
