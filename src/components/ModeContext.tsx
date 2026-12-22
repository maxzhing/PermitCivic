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
  /** The jurisdiction on screen in the workbench, so the header pill and dataset viewer follow it. */
  jurisdiction: ActiveJurisdiction | null;
  setJurisdiction: (j: ActiveJurisdiction) => void;
  /** Open a place in the workbench and bring it into view. Used by the coverage map. */
  openPlace: (id: string) => void;
  subscribePlace: (fn: (id: string) => void) => () => void;
}

export interface ActiveJurisdiction {
  id: string;
  label: string;
  shortLabel: string;
  /** The JSON the header's dataset viewer opens. */
  datasetUrl: string;
}

const ModeCtx = createContext<ModeState | null>(null);

export const MODE_ANCHOR_ID = "modes";
export const preloadGuide = () => void import("./SimpleGuide");

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("workbench");
  const listeners = useRef(new Set<ScenarioListener>());
  const placeListeners = useRef(new Set<(id: string) => void>());
  const [jurisdiction, setJurisdiction] = useState<ActiveJurisdiction | null>(null);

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

  const openPlace = useCallback(
    (id: string) => {
      placeListeners.current.forEach((fn) => fn(id));
      selectMode("workbench", { scroll: true });
    },
    [selectMode],
  );
  const subscribePlace = useCallback((fn: (id: string) => void) => {
    placeListeners.current.add(fn);
    return () => {
      placeListeners.current.delete(fn);
    };
  }, []);

  const value = useMemo(
    () => ({ mode, selectMode, loadScenario, subscribeScenario, jurisdiction, setJurisdiction, openPlace, subscribePlace }),
    [mode, selectMode, loadScenario, subscribeScenario, jurisdiction, openPlace, subscribePlace],
  );
  return <ModeCtx.Provider value={value}>{children}</ModeCtx.Provider>;
}

export function useMode(): ModeState {
  const ctx = useContext(ModeCtx);
  if (!ctx) throw new Error("useMode must be used inside <ModeProvider>");
  return ctx;
}
