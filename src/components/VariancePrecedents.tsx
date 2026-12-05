"use client";

import { useId, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { ArrowUpRight, ChevronDown, Gavel, Play } from "lucide-react";
import { EASE_OUT, PRESS } from "@/lib/motion";
import type { Outcome, Precedent } from "@/lib/precedents";
import { MUNICIPALITY_LABELS } from "@/lib/types";
import { useMode } from "./ModeContext";

type Filter = "all" | "approved" | "denied" | "setback" | "septic-lot";

const FILTERS: { id: Filter; label: string; match: (p: Precedent) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "approved", label: "Approved", match: (p) => p.outcome === "APPROVED" || p.outcome === "APPROVED_WITH_CONDITIONS" },
  { id: "denied", label: "Denied", match: (p) => p.outcome === "DENIED" || p.outcome === "DISMISSED" },
  { id: "setback", label: "Setback", match: (p) => p.categories.includes("setback") },
  { id: "septic-lot", label: "Septic / Lot", match: (p) => p.categories.includes("septic-lot") },
];

const OUTCOME: Record<Outcome, { label: string; cls: string }> = {
  APPROVED: { label: "Approved", cls: "bg-pass/10 text-[#047857] ring-pass/25" },
  APPROVED_WITH_CONDITIONS: { label: "Approved with conditions", cls: "bg-pass/10 text-[#047857] ring-pass/25" },
  DENIED: { label: "Denied", cls: "bg-block/10 text-[#BE123C] ring-block/25" },
  DISMISSED: { label: "Dismissed", cls: "bg-[#475569]/10 text-[#334155] ring-[#475569]/25" },
};

/** Keep zone names like "R-60" on one line. */
const nb = (s: string) => s.replace(/\b(R|RE)-(\d+)/g, "$1‑$2");

export function VariancePrecedents({
  precedents,
  disclaimer,
  varianceStandard,
}: {
  precedents: Precedent[];
  disclaimer: string;
  varianceStandard: { citation: string; summary: string };
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const { loadScenario } = useMode();
  const ids = useId();
  const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[0]!;
  const visible = precedents.filter(active.match);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <LayoutGroup id="precedent-filters">
          <div role="radiogroup" aria-label="Filter cases" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const on = f.id === filter;
              const count = precedents.filter(f.match).length;
              return (
                <motion.button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setFilter(f.id)}
                  {...PRESS}
                  className={`relative isolate inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors ${
                    on ? "text-white" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  {on ? (
                    <motion.span
                      layoutId="precedentFilterPill"
                      className="absolute inset-0 -z-10 rounded-full bg-ink"
                      transition={{ type: "spring", stiffness: 450, damping: 35 }}
                    />
                  ) : (
                    <span className="absolute inset-0 -z-10 rounded-full border border-hairline bg-card" />
                  )}
                  {f.label}
                  <span className={`font-mono text-[11px] tabular ${on ? "text-white/70" : "text-muted"}`}>{count}</span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
        <p className="text-[12.5px] text-muted sm:ml-auto" aria-live="polite">
          {visible.length} of {precedents.length} cases
        </p>
      </div>

      {/* Filtering snaps: no layout animation, so cards never overlap while the list changes. */}
      <ul className="mt-5 grid items-start gap-3 md:grid-cols-2">
        {visible.map((p) => {
          const isOpen = open === p.id;
          const panelId = `${ids}-${p.id}`;
          const outcome = OUTCOME[p.outcome];
          return (
            <li key={p.id} className={`rounded-2xl border bg-card transition-colors ${isOpen ? "border-ink/30" : "border-hairline hover:border-ink/25"}`}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : p.id)}
                className="grid w-full gap-2 rounded-2xl p-5 text-left"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex h-6 items-center rounded-md px-2 text-[11.5px] font-semibold ring-1 ${outcome.cls}`}>{outcome.label}</span>
                  <span className="font-mono text-[11.5px] text-muted">
                    {nb(p.zone)} · {p.jurisdiction === "UNINCORPORATED" ? "Unincorporated MoCo" : MUNICIPALITY_LABELS[p.jurisdiction]}
                  </span>
                  <span className="ml-auto font-mono text-[11px] text-muted">{p.id}</span>
                </span>
                <span className="flex items-start gap-3">
                  <span className="flex-1 text-[15.5px] font-semibold leading-snug">{nb(p.title)}</span>
                  <ChevronDown
                    className={`mt-0.5 size-4 shrink-0 text-muted transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </span>
                {!isOpen ? <span className="line-clamp-2 text-[13.5px] leading-relaxed text-ink-2">{nb(p.bottleneck)}</span> : null}
              </button>

              <AnimatePresence initial={false}>
                {isOpen ? (
                  <motion.div
                    id={panelId}
                    key="panel"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.24, ease: EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <dl className="grid gap-3 border-t border-dashed border-hairline px-5 pb-5 pt-4 text-[13.5px] leading-relaxed">
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">The bottleneck</dt>
                        <dd className="mt-0.5 text-ink">{nb(p.bottleneck)}</dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">
                          <Gavel className="size-3.5" aria-hidden /> Board ruling (illustrative)
                        </dt>
                        <dd className="mt-0.5 text-ink">{nb(p.ruling)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">What to do differently</dt>
                        <dd className="mt-0.5 text-ink-2">{nb(p.takeaway)}</dd>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {p.relatedRuleIds.map((r) => (
                          <span key={r} className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink-2 ring-1 ring-hairline">
                            {r}
                          </span>
                        ))}
                        <span className="font-mono text-[11px] text-muted">{p.citation}</span>
                      </div>
                    </dl>
                    <div className="px-5 pb-5">
                      <motion.button
                        type="button"
                        onClick={() => loadScenario({ scenario: p.scenario, docId: p.docId, goal: p.goal })}
                        {...PRESS}
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-ink-2"
                      >
                        <Play className="size-3.5" aria-hidden />
                        Load Similar Scenario into Workbench
                      </motion.button>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 grid gap-3 rounded-xl border border-hairline bg-canvas/60 p-4 text-[12.5px] leading-relaxed text-ink-2 md:grid-cols-[1fr_auto] md:items-start">
        <div className="grid gap-1.5">
          <p>
            <span className="font-semibold text-ink">About this sample. </span>
            {disclaimer}
          </p>
          <p>
            <span className="font-semibold text-ink">Variance standard ({varianceStandard.citation}). </span>
            {varianceStandard.summary}
          </p>
        </div>
        <a
          href="/data/moco-variance-precedents.json"
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-hairline bg-card px-3 text-[12.5px] font-medium hover:border-ink/40"
        >
          View JSON <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </div>
    </div>
  );
}
