import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatButton } from "@/components/ChatCenter";
import { api } from "@/services/api";

const conv = { id: 5, other: { user_id: 2, full_name: "Ada Admin", role: "admin" }, last_message: "Welcome aboard", last_message_at: new Date().toISOString(), unread: 2, can_reply: true, reply_blocked_reason: null };
const msg = (id: number, mine: boolean, body: string) => ({ id, conversation_id: 5, sender_id: mine ? 1 : 2, body, created_at: new Date().toISOString(), mine });
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ChatButton /></QueryClientProvider>);

function mockGet(opts: { canWrite?: boolean } = {}) {
  return vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    if (url === "/chat/unread-count") return { data: { count: 2 } } as never;
    if (url === "/chat/conversations") return { data: [conv] } as never;
    if (url === "/chat/contacts") return { data: [{ user_id: 2, full_name: "Ada Admin", role: "admin" }] } as never;
    if (url.startsWith("/chat/with/")) return { data: { conversation_id: 5, can_write: opts.canWrite ?? true, reason: "You can reply once this employee has messaged you." } } as never;
    if (url.includes("/messages")) return { data: [msg(1, false, "Welcome aboard")] } as never;
    return { data: {} } as never;
  });
}
afterEach(() => vi.restoreAllMocks());

describe("Chat", () => {
  it("shows the unread count on the icon, lists conversations and opens a thread", async () => {
    mockGet();
    vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);
    wrap();
    await userEvent.click(await screen.findByRole("button", { name: /Messages, 2 unread/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Ada Admin/ }));
    expect((await screen.findAllByText("Welcome aboard")).length).toBeGreaterThan(0);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/chat/conversations/5/read"));
  });

  it("sends a message with Enter", async () => {
    mockGet();
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: msg(2, true, "Hi") } as never);
    wrap();
    await userEvent.click(await screen.findByRole("button", { name: /Messages/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Ada Admin/ }));
    await userEvent.type(await screen.findByLabelText("Message"), "Hi there{Enter}");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/chat/messages", { recipient_id: 2, body: "Hi there" }));
  });

  it("starts a new chat from the people picker", async () => {
    mockGet();
    wrap();
    await userEvent.click(await screen.findByRole("button", { name: /Messages/ }));
    await userEvent.click(await screen.findByRole("button", { name: /New chat/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Ada Admin/ }));
    expect(await screen.findByLabelText("Message")).toBeInTheDocument();
  });

  it("hides the composer and explains why when writing is not allowed", async () => {
    mockGet({ canWrite: false });
    wrap();
    await userEvent.click(await screen.findByRole("button", { name: /Messages/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Ada Admin/ }));
    expect(await screen.findByText(/once this employee has messaged you/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Message")).toBeNull();
  });
});
