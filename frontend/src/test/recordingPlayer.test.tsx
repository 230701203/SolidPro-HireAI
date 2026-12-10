import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RecordingPlayer from "@/components/RecordingPlayer";

describe("RecordingPlayer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tells the reviewer why when the server says the file is missing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: { message: "The audio file for this recording is missing on the server." } }) }));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/missing on the server/);
  });

  it("explains a permission problem", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/do not have permission/));
  });

  it("plays normally from the authorised endpoint", () => {
    render(<RecordingPlayer id={3} label="Answer 1" />);
    expect(screen.getByLabelText("Answer 1")).toHaveAttribute("src", "/api/recordings/3/file");
  });
});
