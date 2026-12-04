"use client";

import { motion, type Variants } from "framer-motion";
import { EASE_OUT, VIEWPORT_ONCE } from "@/lib/motion";

const reveal: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.52, ease: EASE_OUT } },
};

const grid: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};

/** Fades a block up once, when 15% of it is in view. */
export function Reveal({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={reveal} initial="hidden" whileInView="show" viewport={VIEWPORT_ONCE}>
      {children}
    </motion.div>
  );
}

/** A grid whose RevealItem children enter 70ms apart. */
export function RevealGrid({ children, className, as = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "ol" }) {
  const Tag = as === "ol" ? motion.ol : motion.div;
  return (
    <Tag className={className} variants={grid} initial="hidden" whileInView="show" viewport={VIEWPORT_ONCE}>
      {children}
    </Tag>
  );
}

export function RevealItem({ children, className, as = "div" }: { children: React.ReactNode; className?: string; as?: "div" | "li" }) {
  const Tag = as === "li" ? motion.li : motion.div;
  return (
    <Tag className={className} variants={reveal}>
      {children}
    </Tag>
  );
}
