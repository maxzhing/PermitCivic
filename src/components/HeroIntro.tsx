"use client";

import { motion } from "framer-motion";
import { EASE_OUT } from "@/lib/motion";
import { MODE_ANCHOR_ID } from "./ModeContext";
import { ModeTabs } from "./ModeTabs";
import { ModeViews } from "./ModeViews";

/** The one orchestrated page-load moment: eyebrow, headline, subtitle, then the view tabs and workbench. */
export function HeroIntro({ workbench }: { workbench: React.ReactNode }) {
  return (
    <>
      <div className="max-w-[860px]">
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0, ease: EASE_OUT }}
          className="inline-flex items-center gap-2 rounded-full border border-hairline bg-card/80 px-3 py-1 text-[12.5px] text-ink-2"
        >
          <span className="font-mono text-[11.5px] text-muted">MD</span>
          Montgomery County accessory dwelling units, after October 5, 2026
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.08, ease: EASE_OUT }}
          className="mt-5 text-[clamp(2.2rem,5.4vw,4rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance"
        >
          Find out if your ADU clears county rules before you hire an architect.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.16, ease: EASE_OUT }}
          className="mt-5 max-w-[64ch] text-[17px] leading-relaxed text-ink-2"
        >
          PermitClear checks a backyard cottage, basement apartment or garage conversion against the open ZTA 26-06 ruleset:
          size, lot coverage, setbacks, sprinklers, parking and the order your filings must go in. Every finding cites the code
          section it comes from.
        </motion.p>
      </div>
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.52, delay: 0.24, ease: EASE_OUT }}
        id={MODE_ANCHOR_ID}
        className="mt-10 scroll-mt-24"
      >
        <div className="mb-5 flex justify-center sm:justify-start">
          <ModeTabs group="inline" variant="inline" />
        </div>
        <ModeViews workbench={workbench} />
      </motion.div>
    </>
  );
}
