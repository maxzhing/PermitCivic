"use client";

import { motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";

const STEPS = [
  "Extracting Municipal Text",
  "Auditing ZTA 26-06 Deterministic Rules",
  "Synthesizing Bureaucratic Traps",
] as const;

export function AnalysisStepper({ step }: { step: number }) {
  return (
    <div className="rounded-2xl border border-hairline bg-card px-5 py-5 sm:px-6" role="status" aria-label="Running diagnostic">
      <div className="h-[3px] overflow-hidden rounded-full bg-hairline">
        <motion.div
          className="h-full origin-left rounded-full bg-ink"
          initial={{ scaleX: 0.04 }}
          animate={{ scaleX: (step + 1) / STEPS.length }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {STEPS.map((label, i) => {
          const state = i < step ? "done" : i === step ? "active" : "pending";
          return (
            <li key={label} className="flex items-center gap-2.5">
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold transition-colors ${
                  state === "done"
                    ? "border-pass bg-pass text-white"
                    : state === "active"
                      ? "border-ink text-ink"
                      : "border-hairline text-muted"
                }`}
              >
                {state === "done" ? (
                  <Check className="size-3.5" aria-hidden />
                ) : state === "active" ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <span className="font-mono">{i + 1}</span>
                )}
              </span>
              <span className={`text-[13px] ${state === "pending" ? "text-muted" : "font-medium text-ink"}`}>
                {i + 1}. {label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
