import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import WritingQuestion from "@/components/WritingQuestion";
import { countWords, limitWords } from "@/utils/words";

describe("word helpers", () => {
  it("counts words the way the server does", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  one   two\nthree ")).toBe(3);
  });
  it("cuts to the maximum and keeps spacing", () => {
    expect(limitWords("a b c d", 3)).toBe("a b c");
    expect(limitWords("a  b\nc ", 5)).toBe("a  b\nc ");
    expect(countWords(limitWords("word ".repeat(150), 100))).toBe(100);
  });
});

function Harness({ min = 5, max = 8 }: { min?: number; max?: number }) {
  const [v, setV] = useState("");
  return <WritingQuestion topic="Write an email to your manager." kind="email" value={v} min={min} max={max} onChange={setV} />;
}

describe("WritingQuestion", () => {
  it("shows the topic and the allowed range", () => {
    render(<Harness />);
    expect(screen.getByText("Write an email to your manager.")).toBeInTheDocument();
    expect(screen.getByText("Email writing")).toBeInTheDocument();
    expect(screen.getByTestId("word-count")).toHaveTextContent("0 / 8 words");
  });

  it("counts live, says how many more are needed, and stops at the maximum", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByLabelText(/your email/i);
    await user.type(box, "one two three");
    expect(screen.getByTestId("word-count")).toHaveTextContent("3 / 8 words · 2 more needed");
    await user.type(box, " four five");
    expect(screen.getByTestId("word-count")).toHaveTextContent("5 / 8 words · good length");
    await user.type(box, " six seven eight nine ten");
    expect(screen.getByTestId("word-count")).toHaveTextContent("8 / 8 words · limit reached");
    expect((box as HTMLTextAreaElement).value.trim().split(/\s+/)).toHaveLength(8);
  });

  it("trims pasted text that is too long", async () => {
    const user = userEvent.setup();
    render(<Harness max={4} min={2} />);
    await user.click(screen.getByLabelText(/your email/i));
    await user.paste("a b c d e f g");
    expect(screen.getByTestId("word-count")).toHaveTextContent("4 / 4 words");
  });
});
