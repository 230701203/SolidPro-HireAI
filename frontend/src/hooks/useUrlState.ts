import { useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * A string filter that lives in the address bar (?q=...), so a filtered list survives a refresh, the Back button
 * and being pasted to a colleague. Behaves like useState; an empty value is removed from the URL.
 */
export function useUrlState(key: string, initial = ""): [string, (v: string) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? initial;
  const set = useCallback((v: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v === "" || v === initial) next.delete(key); else next.set(key, v);
      return next;
    }, { replace: true });
  }, [setParams, key, initial]);
  return [value, set];
}

/** The page number of a list, kept in the URL (?page=3). */
export function useUrlPage(): [number, (p: number) => void] {
  const [v, set] = useUrlState("page", "1");
  const n = Math.max(1, Number.parseInt(v, 10) || 1);
  return [n, useCallback((p: number) => set(String(p)), [set])];
}

/** Go back to page 1 when a filter changes, but not on first render (so a shared ?page=3 link is honoured). */
export function useResetPage(setPage: (p: number) => void, deps: unknown[]) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
