import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/Toast";
import { useLiveUpdates } from "@/hooks/useLiveUpdates";

class FakeES {
  static last: FakeES;
  listeners: Record<string, (e: MessageEvent) => void> = {};
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  closed = false;
  constructor(public url: string) { FakeES.last = this; }
  addEventListener(n: string, f: (e: MessageEvent) => void) { this.listeners[n] = f; }
  close() { this.closed = true; }
}

describe("useLiveUpdates", () => {
  beforeEach(() => { vi.stubGlobal("EventSource", FakeES); });
  afterEach(() => vi.unstubAllGlobals());

  const setup = (enabled = true) => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}><ToastProvider>{children}</ToastProvider></QueryClientProvider>
    );
    const view = renderHook(() => useLiveUpdates(enabled), { wrapper });
    return { spy, view };
  };

  it("refetches everything when the server pushes a notification", () => {
    const { spy } = setup();
    expect(FakeES.last.url).toBe("/api/notifications/stream");
    FakeES.last.listeners.notification({ data: JSON.stringify({ items: [{ id: 1, type: "t", title: "Assessment completed", message: "m", link: null }], unread: 1 }) } as MessageEvent);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("refetches once after a dropped connection comes back, and closes on unmount", () => {
    const { spy, view } = setup();
    FakeES.last.onerror?.();
    FakeES.last.onopen?.();
    expect(spy).toHaveBeenCalledTimes(1);
    FakeES.last.onopen?.();
    expect(spy).toHaveBeenCalledTimes(1);
    const es = FakeES.last;
    view.unmount();
    expect(es.closed).toBe(true);
  });

  it("does not connect when signed out", () => {
    FakeES.last = undefined as unknown as FakeES;
    setup(false);
    expect(FakeES.last).toBeUndefined();
  });
});
