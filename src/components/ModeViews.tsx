"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { motion, type Variants } from "framer-motion";
import { EASE_OUT } from "@/lib/motion";
import { useMode } from "./ModeContext";

// The guide is text-heavy and not needed on first paint; load it on first open (or tab hover).
const SimpleGuide = dynamic(() => import("./SimpleGuide").then((m) => m.SimpleGuide), {
  ssr: false,
  loading: () => <div className="h-[60vh] rounded-2xl border border-dashed border-[#CBD5E1]" aria-busy="true" />,
});

// The outgoing view leaves instantly; the incoming one fades and rises. Both stay mounted,
// so the workbench keeps its inputs and results while the guide is open.
const view: Variants = {
  hidden: { opacity: 0, y: 12, transitionEnd: { display: "none" }, transition: { duration: 0 } },
  shown: { display: "block", opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT } },
};

export function ModeViews({ workbench }: { workbench: React.ReactNode }) {
  const { mode } = useMode();
  const [guideOpened, setGuideOpened] = useState(false);
  if (mode === "guide" && !guideOpened) setGuideOpened(true);

  return (
    <div>
      <motion.div
        id="panel-workbench"
        role="tabpanel"
        aria-labelledby="inline-tab-workbench"
        variants={view}
        initial={false}
        animate={mode === "workbench" ? "shown" : "hidden"}
      >
        {workbench}
      </motion.div>
      <motion.div
        id="panel-guide"
        role="tabpanel"
        aria-labelledby="inline-tab-guide"
        variants={view}
        initial={{ opacity: 0, y: 12, display: "none" }}
        animate={mode === "guide" ? "shown" : "hidden"}
      >
        {guideOpened ? <SimpleGuide /> : null}
      </motion.div>
    </div>
  );
}
