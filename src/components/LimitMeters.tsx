"use client";

import { motion } from "framer-motion";
import { EASE_OUT } from "@/lib/motion";

export interface Meter {
  label: string;
  value: number;
  limit: number;
  unit: string;
}

const nf = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-US");

/** Live bars next to the form: how much of each limit the project uses as the numbers change. */
export function LimitMeters({ meters }: { meters: Meter[] }) {
  const shown = meters.filter((m) => m.value > 0 && m.limit > 0);
  if (!shown.length) return null;
  return (
    <ul className="mt-4 grid gap-3 border-t border-hairline pt-4" aria-label="How much of each limit you use" data-testid="limit-meters">
      {shown.map((m) => {
        const over = m.value > m.limit + 0.05;
        return (
          <li key={m.label}>
            <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span className="text-ink-2">{m.label}</span>
              <span className={`text-right tabular ${over ? "font-semibold text-[#BE123C]" : "text-ink"}`}>
                {nf(m.value)} of {nf(m.limit)} {m.unit}
                {over ? <span className="sr-only"> (over the limit)</span> : null}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-hairline" aria-hidden>
              <motion.div
                className="h-full w-full origin-left rounded-full"
                initial={false}
                animate={{ scaleX: Math.min(m.value / m.limit, 1), backgroundColor: over ? "#E11D48" : "#059669" }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
