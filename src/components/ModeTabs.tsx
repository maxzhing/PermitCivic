"use client";

import { LayoutGroup, motion } from "framer-motion";
import { BookOpen, Wrench } from "lucide-react";
import { PRESS } from "@/lib/motion";
import { preloadGuide, useMode, type Mode } from "./ModeContext";

const TABS: { mode: Mode; label: string; short: string; Icon: typeof Wrench }[] = [
  { mode: "workbench", label: "Diagnostic Workbench", short: "Workbench", Icon: Wrench },
  { mode: "guide", label: "What Does Everything Mean? (Simple Guide)", short: "Simple Guide", Icon: BookOpen },
];

/**
 * Two-tab mode switcher. Each instance gets its own LayoutGroup, so the header and inline
 * switchers both use layoutId="mainModeTabPill" without their pills colliding.
 */
export function ModeTabs({ group, variant }: { group: string; variant: "header" | "inline" }) {
  const { mode, selectMode } = useMode();
  const header = variant === "header";

  return (
    <LayoutGroup id={group}>
      <div
        role="tablist"
        aria-label="View"
        className={`inline-flex items-center gap-1 rounded-full border border-hairline bg-card/90 p-1 ${
          header ? "" : "shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
        }`}
      >
        {TABS.map(({ mode: m, label, short, Icon }) => {
          const active = mode === m;
          return (
            <motion.button
              key={m}
              type="button"
              role="tab"
              id={`${group}-tab-${m}`}
              aria-selected={active}
              aria-controls={`panel-${m}`}
              onClick={() => selectMode(m, { scroll: header })}
              onMouseEnter={m === "guide" ? preloadGuide : undefined}
              onFocus={m === "guide" ? preloadGuide : undefined}
              {...PRESS}
              className={`relative isolate inline-flex items-center gap-1.5 rounded-full font-medium transition-colors duration-200 ${
                header ? "h-8 px-3 text-[12.5px]" : "h-10 px-4 text-[13.5px]"
              } ${active ? "text-white" : "text-ink-2 hover:text-ink"}`}
            >
              {active ? (
                <motion.span
                  layoutId="mainModeTabPill"
                  className="absolute inset-0 -z-10 rounded-full bg-ink"
                  transition={{ type: "spring", stiffness: 450, damping: 35 }}
                />
              ) : null}
              <Icon className="size-3.5 shrink-0" aria-hidden />
              {header ? (
                <>
                  <span className="xl:hidden">{short}</span>
                  <span className="hidden xl:inline">{label}</span>
                </>
              ) : (
                <>
                  <span className="sm:hidden">{short}</span>
                  <span className="hidden sm:inline">{label}</span>
                </>
              )}
            </motion.button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
