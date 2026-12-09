import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RecordingPlayer from "@/components/RecordingPlayer";

describe("RecordingPlayer", () => {
  it("plays from the authorised endpoint and explains a failure instead of showing a dead player", () => {
    const { container } = render(<RecordingPlayer id={9} label="Recording for question 1, take 1" />);
    const audio = container.querySelector("audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe("/api/recordings/9/file");
    expect(audio.getAttribute("preload")).toBe("none"); // listening is logged, so nothing loads until someone presses play
    fireEvent.error(audio);
    expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(container.querySelector("audio")).not.toBeNull();
  });
});
