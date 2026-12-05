"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ScenarioRequest } from "@/lib/scenario";

export type Mode = "workbench" | "guide";

type ScenarioListener = (req: ScenarioRequest) => void;

interface ModeState {
  mode: Mode;
  /** Switch views. With `scroll`, bring the view into sight (used from the header and the guide's CTA). */
  selectMode: (mode: Mode, opts?: { scroll?: boolean }) => void;
  /** Hand a scenario to the workbench (fills the form and runs it). Used by the precedents archive. */
  loadScenario: (req: ScenarioRequest) => void;
  /** The workbench registers here; returns an unsubscribe function. */
  subscribeScenario: (fn: ScenarioListener) => () => void;
}

const ModeCtx = createContext<ModeState | null>(null);

export const MODE_ANCHOR_ID = "modes";
export const preloadGuide = () => void import("./SimpleGuide");

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("workbench");
  const listeners = useRef(new Set<ScenarioListener>());

  const selectMode = useCallback((next: Mode, opts?: { scroll?: boolean }) => {
    setMode(next);
    if (opts?.scroll) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Wait one frame so the newly shown view has layout before scrolling to it.
      requestAnimationFrame(() =>
        document.getElementById(MODE_ANCHOR_ID)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }),
      );
    }
  }, []);

  const loadScenario = useCallback((req: ScenarioRequest) => {
    setMode("workbench");
    // Next frame: the workbench view is visible again before it scrolls to its results.
    requestAnimationFrame(() => listeners.current.forEach((fn) => fn(req)));
  }, []);

  const subscribeScenario = useCallback((fn: ScenarioListener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const value = useMemo(
    () => ({ mode, selectMode, loadScenario, subscribeScenario }),
    [mode, selectMode, loadScenario, subscribeScenario],
  );
  return <ModeCtx.Provider value={value}>{children}</ModeCtx.Provider>;
}

export function useMode(): ModeState {
  const ctx = useContext(ModeCtx);
  if (!ctx) throw new Error("useMode must be used inside <ModeProvider>");
  return ctx;
}
