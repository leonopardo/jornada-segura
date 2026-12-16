"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Polling ligero (1.5 s) con ETag/304, pausado cuando la pestaña no está visible
// y con backoff a 5 s si hay errores. design.md §9

export function usePolling<T>(url: string | null, opts: { intervalMs?: number; initial?: T } = {}) {
  const interval = opts.intervalMs ?? 1500;
  const [data, setData] = useState<T | undefined>(opts.initial);
  const [error, setError] = useState(false);
  const etag = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef(false);
  const urlRef = useRef(url);
  urlRef.current = url;

  const tick = useCallback(async () => {
    const u = urlRef.current;
    if (!u || inflight.current) return;
    inflight.current = true;
    let delay = interval;
    try {
      if (document.visibilityState === "visible") {
        const res = await fetch(u, {
          headers: etag.current ? { "If-None-Match": etag.current } : {},
          cache: "no-store",
          credentials: "same-origin",
        });
        if (res.status === 401) {
          window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
          return;
        }
        if (res.status === 200) {
          etag.current = res.headers.get("ETag");
          setData((await res.json()) as T);
          setError(false);
        } else if (res.status !== 304) {
          setError(true);
          delay = 5000;
        } else setError(false);
      }
    } catch {
      setError(true);
      delay = 5000;
    } finally {
      inflight.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(tick, delay);
    }
  }, [interval]);

  useEffect(() => {
    etag.current = null;
    if (!url) return;
    void tick();
    const onVis = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [url, tick]);

  const refresh = useCallback(() => {
    etag.current = null;
    void tick();
  }, [tick]);

  return { data, error, refresh };
}
