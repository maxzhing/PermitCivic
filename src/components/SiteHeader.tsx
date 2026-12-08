"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { motion, useScroll, useSpring } from "framer-motion";
import { Braces } from "lucide-react";
import { PRESS } from "@/lib/motion";
import { BrandMark } from "./BrandMark";
import { ModeTabs } from "./ModeTabs";
import { useMode } from "./ModeContext";

// The drawer (and its JSON highlighter) loads only when someone opens it.
const DatasetDrawer = dynamic(() => import("./DatasetDrawer").then((m) => m.DatasetDrawer), { ssr: false });

const preloadDrawer = () => void import("./DatasetDrawer");

export function SiteHeader({ ordinancePill }: { ordinancePill: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const { jurisdiction } = useMode();
  const datasetUrl = jurisdiction?.datasetUrl ?? "/data/moco-adu-rules.json";

  useEffect(() => {
    // Subscribe to the derived boolean only, so scrolling does not re-render the header every frame.
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 280, damping: 32, restDelta: 0.001 });

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const openDrawer = () => {
    setDrawerMounted(true);
    setDrawerOpen(true);
  };

  return (
    <>
      <header data-print="hide" className="sticky top-0 z-40 h-16">
        {/* Glass layer: only its opacity animates, so the transition stays on the compositor. */}
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-0 border-b border-hairline bg-[rgba(250,249,246,0.88)] backdrop-blur-[12px] transition-opacity duration-[220ms] ease-out-civic ${
            scrolled ? "opacity-100" : "opacity-0"
          }`}
        />
        <div className="relative mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-5 sm:px-8">
          <a href="#top" className="flex items-center gap-2.5 rounded-md" aria-label="PermitClear, back to top">
            <BrandMark />
            <span className="text-[15px] font-semibold tracking-[-0.01em]">PermitClear</span>
          </a>
          <span className="hidden items-center gap-1.5 rounded-full border border-hairline bg-card px-2.5 py-1 font-mono text-[11.5px] text-ink-2 lg:inline-flex">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-pass opacity-50 motion-reduce:animate-none" />
              <span className="relative inline-flex size-1.5 rounded-full bg-pass" />
            </span>
            <span data-testid="ordinance-pill">{jurisdiction?.shortLabel ?? ordinancePill}</span>
          </span>
          <nav aria-label="Views" className="ml-auto hidden md:block">
            <ModeTabs group="header" variant="header" />
          </nav>
          <motion.button
            type="button"
            onClick={openDrawer}
            onMouseEnter={preloadDrawer}
            onFocus={preloadDrawer}
            {...PRESS}
            className="ml-auto inline-flex md:ml-3 h-9 items-center gap-2 rounded-lg border border-ink/90 bg-ink px-3.5 text-[13px] font-medium text-white shadow-[0_1px_0_rgba(255,255,255,0.12)_inset] transition-colors hover:bg-ink-2"
          >
            <Braces className="size-4" aria-hidden />
            <span className="hidden sm:inline">Inspect Open Dataset (JSON)</span>
            <span className="sm:hidden">Dataset</span>
          </motion.button>
        </div>
        <motion.div
          aria-hidden
          className="absolute inset-x-0 top-16 h-[2px] origin-left bg-pass"
          style={{ scaleX: progress }}
        />
      </header>
      {drawerMounted ? <DatasetDrawer open={drawerOpen} onClose={closeDrawer} url={datasetUrl} /> : null}
    </>
  );
}
