"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

export type Mode = "workbench" | "guide";

interface ModeState {
  mode: Mode;
  /** Switch views. With `scroll`, bring the view into sight (used from the header and the guide's CTA). */
  selectMode: (mode: Mode, opts?: { scroll?: boolean }) => void;
}

const ModeCtx = createContext<ModeState | null>(null);

export const MODE_ANCHOR_ID = "modes";
export const preloadGuide = () => void import("./SimpleGuide");

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("workbench");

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

  const value = useMemo(() => ({ mode, selectMode }), [mode, selectMode]);
  return <ModeCtx.Provider value={value}>{children}</ModeCtx.Provider>;
}

export function useMode(): ModeState {
  const ctx = useContext(ModeCtx);
  if (!ctx) throw new Error("useMode must be used inside <ModeProvider>");
  return ctx;
}
