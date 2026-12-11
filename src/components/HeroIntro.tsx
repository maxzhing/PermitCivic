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
          FOR HOMEOWNERS CONSIDERING AN ADU • MONTGOMERY COUNTY, MD &amp; WASHINGTON, D.C.
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.08, ease: EASE_OUT }}
          className="mt-5 text-[clamp(2rem,4.6vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-balance"
        >
          Check your lot against the ADU rules before you pay for design.
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.16, ease: EASE_OUT }}
          className="mt-5 max-w-[64ch] text-[17px] leading-relaxed text-ink-2"
        >
          The zoning code is online. What takes time is applying it to one lot: the ADU rules, your zone&apos;s accessory-building
          setbacks (which grow with height and length), coverage, parking, and the order DHCA and DPS want things filed. Enter
          your numbers and PermitClear checks them, cites each section, lists the filing steps and sketches a whole-project
          budget. It is a first screen, not a design or a county decision: a survey, an architect and the county&apos;s review
          settle the rest.
        </motion.p>
        <motion.ul
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.2, ease: EASE_OUT }}
          className="mt-6 grid max-w-[860px] gap-3 text-[14px] leading-relaxed text-ink-2 sm:grid-cols-3"
        >
          <li className="rounded-xl border border-hairline bg-card/80 px-4 py-3">
            <span className="block font-semibold text-ink">Who it is for</span>
            Homeowners deciding whether an ADU is worth pursuing, before hiring an architect.
          </li>
          <li className="rounded-xl border border-hairline bg-card/80 px-4 py-3">
            <span className="block font-semibold text-ink">What you get</span>
            A rule-by-rule check with citations, the filing order, fees, and planning ranges for design and construction.
          </li>
          <li className="rounded-xl border border-hairline bg-card/80 px-4 py-3">
            <span className="block font-semibold text-ink">What it is not</span>
            A site plan, a design or a permit. &ldquo;Likely allowed&rdquo; is the strongest answer it gives.
          </li>
        </motion.ul>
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
