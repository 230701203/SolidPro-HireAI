import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RecordingPlayer from "@/components/RecordingPlayer";

describe("RecordingPlayer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tells the reviewer why when the server says the file is missing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: { message: "The audio file for this recording is missing on the server." } }) }));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await Promise.resolve();
    fireEvent.error(screen.getByLabelText("Answer 1"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/missing on the server/);
  });

  it("explains a permission problem", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await Promise.resolve();
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/do not have permission/));
  });

  it("plays from the authorised endpoint, loads nothing until play, and can be retried after a failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    const { container } = render(<RecordingPlayer id={9} label="Recording for question 1, take 1" />);
    const audio = container.querySelector("audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe("/api/recordings/9/file");
    expect(audio.getAttribute("preload")).toBe("none"); // listening is logged, so nothing loads until someone presses play
    fireEvent.error(audio);
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be played");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(container.querySelector("audio")).not.toBeNull();
  });

  it("shows the saved length before anything is loaded, then plays", () => {
    const { container } = render(<RecordingPlayer id={4} label="Answer 1" durationMs={12300} />);
    expect(container.querySelector("audio")).toBeNull();
    const play = screen.getByRole("button", { name: "Play Answer 1, 0:12" });
    expect(play).toHaveTextContent("0:00 / 0:12");
    fireEvent.click(play);
    expect(container.querySelector("audio")?.getAttribute("src")).toBe("/api/recordings/4/file");
  });

  const reply = (bytes: number[], total: number) => vi.fn().mockResolvedValue({
    ok: true, status: 206, headers: { get: () => `bytes 0-63/${total}` }, arrayBuffer: async () => new Uint8Array(bytes).buffer,
  });

  it("says when the saved file is nearly empty", async () => {
    vi.stubGlobal("fetch", reply([0x1a, 0x45, 0xdf, 0xa3], 40));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await Promise.resolve();
    fireEvent.error(screen.getByLabelText("Answer 1"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/only 40 bytes/);
  });

  it("says when the saved file is not audio", async () => {
    vi.stubGlobal("fetch", reply([1, 2, 3, 4, 5, 6, 7, 8], 50000));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await Promise.resolve();
    fireEvent.error(screen.getByLabelText("Answer 1"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not valid audio/);
  });

  it("offers a download when the format is audio but unplayable", async () => {
    vi.stubGlobal("fetch", reply([0x1a, 0x45, 0xdf, 0xa3], 50000));
    render(<RecordingPlayer id={3} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await Promise.resolve();
    fireEvent.error(screen.getByLabelText("Answer 1"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/cannot play its format/);
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute("href", "/api/recordings/3/file");
  });

  it("falls back to playing a downloaded copy when streaming fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).buffer }));
    const create = vi.fn().mockReturnValue("blob:local-copy");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    const { container } = render(<RecordingPlayer id={5} label="Answer 1" />);
    fireEvent.error(screen.getByLabelText("Answer 1"));
    await waitFor(() => expect((container.querySelector("audio") as HTMLAudioElement).getAttribute("src")).toBe("blob:local-copy"));
    expect((create.mock.calls[0][0] as Blob).type).toBe("audio/webm");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
