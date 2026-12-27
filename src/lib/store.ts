"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { todayIso } from "./dates";
import { importOld, isOldState } from "./import";
import { initialState, isState, rollover } from "./state";
import type { State } from "./types";

export type Status = "loading" | "ready" | "login" | "error";
export type Sync = "saved" | "saving" | "failed" | "conflict";
const KEY = "tavola2";

/**
 * Loads once, saves after each change. A failed load never yields an empty
 * family, so nothing can be saved over real data.
 */
export function useStore() {
  const [state, setState] = useState<State | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [sync, setSync] = useState<Sync>("saved");
  const [local, setLocal] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const ref = useRef<{ state: State | null; version: number; local: boolean; dirty: boolean; busy: boolean; timer?: ReturnType<typeof setTimeout> }>(
    { state: null, version: 0, local: false, dirty: false, busy: false });

  const adopt = useCallback((next: State) => {
    ref.current.state = next;
    setState(next);
  }, []);

  const save = useCallback(async () => {
    const r = ref.current;
    if (r.busy || !r.dirty || !r.state) return;
    r.busy = true; r.dirty = false; setSync("saving");
    let retry = false;
    try {
      if (r.local) localStorage.setItem(KEY, JSON.stringify(r.state));
      else {
        const res = await fetch("/api/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state: r.state, version: r.version }) });
        if (res.status === 409) {
          const fresh = await (await fetch("/api/state")).json();
          r.version = fresh.version; r.dirty = false; adopt(fresh.state); setSync("conflict");
          return;
        }
        if (res.status === 401) { r.dirty = true; setStatus("login"); return; }
        if (!res.ok) throw new Error(String(res.status));
        r.version = (await res.json()).version;
      }
      setSync("saved"); retry = r.dirty;
    } catch {
      r.dirty = true; setSync("failed");
    } finally {
      r.busy = false;
      if (retry) void save();
    }
  }, [adopt]);

  const update = useCallback((fn: (s: State) => State) => {
    const r = ref.current;
    if (!r.state) return;
    const next = fn(r.state);
    if (next === r.state) return;
    adopt(next);
    r.dirty = true;
    clearTimeout(r.timer);
    r.timer = setTimeout(save, 400);
  }, [adopt, save]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.status === 401) return setStatus("login");
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const r = ref.current;
      if (r.dirty || r.busy) return; // edited while loading: keep the edit
      r.local = data.mode === "local";
      setLocal(r.local);
      setInviteCode(data.inviteCode ?? null);
      let loaded: unknown = data.state;
      if (r.local) {
        const stored = localStorage.getItem(KEY);
        loaded = stored ? JSON.parse(stored) : null;
      }
      // data of the previous app: converted here, the original is kept by the server
      if (loaded && !isState(loaded) && isOldState(loaded)) loaded = importOld(initialState(), loaded);
      if (loaded && !isState(loaded)) throw new Error("unreadable");
      r.version = data.version ?? 0;
      adopt((loaded as State | null) ?? initialState());
      setStatus("ready");
      update((s) => rollover(s, todayIso()));
    } catch {
      setStatus("error");
    }
  }, [adopt, update]);

  useEffect(() => {
    void load();
    // coming back to the tab: pick up the other parent's changes
    const onVisible = () => {
      if (document.visibilityState === "visible" && !ref.current.dirty && !ref.current.busy && !ref.current.local) void load();
      else if (document.visibilityState === "hidden") void save();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, save]);

  return { state, status, sync, local, inviteCode, update, reload: load };
}
