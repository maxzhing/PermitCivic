"use client";

import { motion } from "framer-motion";
import { EASE_OUT } from "@/lib/motion";
import { MODE_ANCHOR_ID } from "./ModeContext";
import { ModeTabs } from "./ModeTabs";
import { ModeViews } from "./ModeViews";

/** The one orchestrated page-load moment: eyebrow, headline, subtitle, then the view tabs and the workbench directly below. */
export function HeroIntro({ workbench }: { workbench: React.ReactNode }) {
  return (
    <>
      <div className="max-w-[860px]">
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0, ease: EASE_OUT }}
          className="inline-flex items-center rounded-full border border-hairline bg-card/80 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-2 sm:text-[11.5px]"
        >
          OPEN ZONING COMPILER • DETERMINISTIC CIVIC INFRASTRUCTURE
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.08, ease: EASE_OUT }}
          className="mt-5 text-[clamp(2rem,4.6vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-balance"
        >
          Municipal permitting rules are locked in scanned PDFs. We compile them into deterministic code.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.16, ease: EASE_OUT }}
          className="mt-5 max-w-[64ch] text-[17px] leading-relaxed text-ink-2"
        >
          General AI chatbots hallucinate repealed housing caps and miss filing sequences. PermitClear pairs open, ordinance-stamped
          JSON rulesets with a local GPU OCR pipeline to turn zoning codes and scanned variance rulings into cited pre-architect
          audits. Live benchmark: Montgomery County, MD (ZTA 26-06 &amp; Bill 41-26) + Washington, D.C.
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
