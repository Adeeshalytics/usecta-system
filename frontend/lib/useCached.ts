"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { load, peek } from "./cache";

/** Data for a page: the last answer for `key` straight away, then the current one.
 *  `every` (ms) also refreshes on a timer and whenever you come back to the tab. */
export function useCached<T>(key: string, ask: () => Promise<T>, every?: number) {
  const [failed, setFailed] = useState<{ key: string; error?: string }>({ key });
  const [version, setVersion] = useState(0);
  const latest = useRef(ask);
  latest.current = ask;

  useEffect(() => {
    let alive = true;
    const refresh = () =>
      load(key, latest.current).then(
        () => alive && setFailed({ key }), // a new object: shows the new answer
        (e) => alive && setFailed({ key, error: e instanceof Error ? e.message : "Could not load this" })
      );
    refresh();
    const timer = every ? setInterval(refresh, every) : undefined;
    const onVisible = () => document.visibilityState === "visible" && refresh();
    if (every) document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, every, version]);

  const reload = useCallback(() => {
    setFailed((f) => ({ key: f.key }));
    setVersion((v) => v + 1);
  }, []);

  const data = peek<T>(key);
  const error = failed.key === key ? failed.error : undefined;
  return { data, error, loading: data === undefined && !error, reload };
}

/** The value once it has stopped changing for a moment (search boxes). The first
 *  value is used at once, so a page never waits before its first load. */
export function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
