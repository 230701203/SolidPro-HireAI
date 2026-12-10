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

  it("plays from the authorised endpoint, loads nothing until play, and can be retried after a failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    const { container } = render(<RecordingPlayer id={9} label="Recording for question 1, take 1" />);
    const audio = container.querySelector("audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe("/api/recordings/9/file");
    expect(audio.getAttribute("preload")).toBe("none"); // listening is logged, so nothing loads until someone presses play
    fireEvent.error(audio);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be played");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(container.querySelector("audio")).not.toBeNull();
  });
});
