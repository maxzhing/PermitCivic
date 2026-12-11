"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useReducedMotion, type Variants } from "framer-motion";
import { Check, ClipboardCopy, Download, FireExtinguisher, HelpCircle, Link2, PiggyBank, Receipt } from "lucide-react";
import { EASE_OUT, PRESS } from "@/lib/motion";
import type { AuditData } from "@/lib/audit";
import { ExportAuditButton } from "./AuditSheet";
import { checklistToMarkdown, reportToMarkdown } from "@/lib/report";
import { feeBreakdown, feeTotal, feeWaived, hardwareRange, savingsRange } from "@/lib/softCosts";
import type { ProjectBudget, ReportView, RuleStatus, SoftCostSummary, Verdict } from "@/lib/types";

const VERDICT_TONE: Record<Verdict, { color: string; tint: string; note: string }> = {
  "LIKELY ALLOWED": { color: "#059669", tint: "rgba(5,150,105,0.07)", note: "" },
  "CONDITIONAL / NEEDS VARIANCE": { color: "#D97706", tint: "rgba(217,119,6,0.08)", note: "Can work once the blockers are resolved" },
  RESTRICTED: { color: "#E11D48", tint: "rgba(225,29,72,0.06)", note: "Does not fit this pathway as proposed" },
  "INSUFFICIENT INFO": { color: "#475569", tint: "rgba(71,85,105,0.07)", note: "More project detail is needed" },
};

const STATUS_STYLE: Record<RuleStatus, string> = {
  PASS: "bg-pass/10 text-[#047857] ring-pass/25",
  WARNING: "bg-warn/10 text-[#B45309] ring-warn/30",
  BLOCKER: "bg-block/10 text-[#BE123C] ring-block/25",
};

/** Keep zone names like "R-60" on one line. */
const nb = (s: string) => s.replace(/\bR-(\d+)/g, "R\u2011$1");

const cascade: Variants = {
  hidden: {},
  show: { transition: { delayChildren: 0.2, staggerChildren: 0.06 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.42, ease: EASE_OUT } },
};
const pillList: Variants = {
  hidden: {},
  show: { transition: { delayChildren: 0.08, staggerChildren: 0.04 } },
};
const pill: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT } },
};
const trapList: Variants = {
  hidden: {},
  show: { transition: { delayChildren: 0.06, staggerChildren: 0.07 } },
};
const trap: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.36, ease: EASE_OUT } },
};

/**
 * Counts 0 -> value over 550ms. Writes straight to the DOM node, so the 30-odd frames of the
 * count do not re-render the report. Screen readers get the final value from the sr-only copy.
 */
function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce) {
      node.textContent = `${value}${suffix}`;
      return;
    }
    const controls = animate(0, value, {
      duration: 0.55,
      ease: EASE_OUT,
      onUpdate: (v) => {
        node.textContent = `${Math.round(v)}${suffix}`;
      },
    });
    // Frames can pause (background tab, throttled renderer); the score must still land.
    const settle = window.setTimeout(() => {
      controls.stop();
      node.textContent = `${value}${suffix}`;
    }, 600);
    return () => {
      controls.stop();
      window.clearTimeout(settle);
    };
  }, [value, suffix, reduce]);
  return (
    <>
      {/* Starts at 0 so there is no one-frame flash of the final value; React never rewrites
          this text afterwards because the rendered string does not change. */}
      <span ref={ref} aria-hidden>
        {reduce ? `${value}${suffix}` : `0${suffix}`}
      </span>
      <span className="sr-only">{`${value}${suffix}`}</span>
    </>
  );
}

/** Clipboard write with a fallback for browsers or frames where the async API is blocked. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** A button whose label morphs to a confirmation for 1.8 s. */
function MorphButton({
  done,
  onClick,
  icon,
  label,
  doneLabel,
}: {
  done: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  doneLabel: string;
}) {
  const swap = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: 0.16 } };
  return (
    <motion.button
      type="button"
      onClick={onClick}
      {...PRESS}
      className="inline-flex h-10 min-w-[200px] items-center justify-center gap-2 rounded-lg border border-hairline px-4 text-[13.5px] font-medium transition-colors hover:border-ink/40"
    >
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <motion.span key="done" {...swap} className="inline-flex items-center gap-2 text-pass">
            <Check className="size-4" strokeWidth={2.5} aria-hidden /> {doneLabel}
          </motion.span>
        ) : (
          <motion.span key="idle" {...swap} className="inline-flex items-center gap-2">
            {icon} {label}
          </motion.span>
        )}
      </AnimatePresence>
      <span className="sr-only" role="status">
        {done ? doneLabel : ""}
      </span>
    </motion.button>
  );
}

/** Three-up money strip under the verdict: filing fees, mandated hardware, rework avoided. */
function SoftCostStrip({ s }: { s: SoftCostSummary }) {
  const total = feeTotal(s);
  const waived = feeWaived(s);
  const hardware = hardwareRange(s);
  const savings = savingsRange(s);
  const cells = [
    {
      Icon: Receipt,
      label: s.filingFees.title ?? "County & utility filing fees",
      value: total ?? s.filingFees.unsetValue ?? "Set by the city",
      tone: "text-ink",
      detail: feeBreakdown(s),
      extra: waived,
      note: s.filingFees.note,
    },
    {
      Icon: FireExtinguisher,
      label: "Code-mandated hardware",
      value: hardware ?? s.hardware.unsetValue ?? "Set by city code",
      tone: hardware === "$0" ? "text-[#047857]" : "text-ink",
      detail: s.hardware.label,
      extra: "",
      note: s.hardware.note,
    },
    ...(s.savings && savings
      ? [
          {
            Icon: PiggyBank,
            label: "Est. pre-construction savings",
            value: savings,
            tone: "text-[#047857]",
            detail: "Architectural revision fees avoided",
            extra: "",
            note: s.savings.note,
          },
        ]
      : []),
  ];
  return (
    <motion.section
      aria-labelledby="costs-h"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, delay: 0.1, ease: EASE_OUT }}
      className="overflow-hidden rounded-2xl border border-hairline bg-card"
    >
      <header className="flex flex-wrap items-baseline gap-x-3 border-b border-hairline px-5 py-3 sm:px-6">
        <h3 id="costs-h" className="text-[15px] font-semibold">
          Permit and license fees
        </h3>
        <p className="text-[12.5px] text-muted">From the open ruleset; estimates are labeled. Confirm with each agency.</p>
      </header>
      <dl className={`grid divide-y divide-hairline md:divide-x md:divide-y-0 ${cells.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {cells.map(({ Icon, label, value, tone, detail, extra, note }) => (
          <div key={label} className="flex flex-col gap-1 px-5 py-4 sm:px-6">
            <dt className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.04em] text-muted">
              <Icon className="size-3.5" aria-hidden />
              {label}
            </dt>
            <dd className="grid gap-1">
              <span className={`font-mono text-[24px] font-semibold leading-tight tabular ${tone}`}>{value}</span>
              <span className="text-[13px] leading-snug text-ink-2">{detail}</span>
              {extra ? <span className="text-[12.5px] font-medium leading-snug text-[#047857]">{extra}</span> : null}
              <span className="text-[12px] leading-snug text-muted">{note}</span>
            </dd>
          </div>
        ))}
      </dl>
    </motion.section>
  );
}

const usd0 = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const usdRange = (lo: number, hi: number) => (Math.round(lo) === Math.round(hi) ? usd0(lo) : `${usd0(lo)}–${usd0(hi)}`);

/** The whole project, not just the fees: design, sitework, construction. */
function ProjectBudgetCard({ b }: { b: ProjectBudget }) {
  return (
    <motion.section
      aria-labelledby="budget-h"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, delay: 0.14, ease: EASE_OUT }}
      className="overflow-hidden rounded-2xl border border-hairline bg-card"
      data-testid="project-budget"
    >
      <header className="flex flex-wrap items-baseline gap-x-3 border-b border-hairline px-5 py-3 sm:px-6">
        <h3 id="budget-h" className="text-[15px] font-semibold">
          Whole-project budget
        </h3>
        <p className="text-[12.5px] text-muted">{b.note}</p>
      </header>
      <table className="w-full border-collapse text-left text-[13.5px]">
        <caption className="sr-only">Planning ranges for each part of the project</caption>
        <tbody className="divide-y divide-hairline">
          {b.lines.map((l) => (
            <tr key={l.label} className={l.largest ? "bg-canvas/60" : ""}>
              <th scope="row" className="px-5 py-2.5 align-top font-normal sm:px-6">
                <span className={`block ${l.largest ? "font-semibold text-ink" : "text-ink"}`}>
                  {l.label}
                  {l.largest ? <span className="ml-2 rounded bg-ink px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-white">Largest cost</span> : null}
                </span>
                <span className="mt-0.5 block text-[11.5px] text-muted">{l.basis}</span>
              </th>
              <td className="whitespace-nowrap px-5 py-2.5 text-right align-top font-mono tabular text-ink sm:px-6">{usdRange(l.lowUsd, l.highUsd)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-ink/20">
            <th scope="row" className="px-5 py-3 font-semibold sm:px-6">
              Planning total
            </th>
            <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[16px] font-semibold tabular sm:px-6">{usdRange(b.totalLowUsd, b.totalHighUsd)}</td>
          </tr>
        </tfoot>
      </table>
      {b.sources.length ? (
        <p className="border-t border-hairline px-5 py-2.5 text-[11.5px] leading-relaxed text-muted sm:px-6">
          Sources:{" "}
          {b.sources.map((src, i) => (
            <span key={src.url}>
              {i ? "; " : ""}
              <a href={src.url} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
                {src.label}
              </a>
            </span>
          ))}
        </p>
      ) : null}
    </motion.section>
  );
}

export function ResultsReport({ report, getShareUrl }: { report: ReportView; getShareUrl: () => string }) {
  const [done, setDone] = useState<ReadonlySet<number>>(() => new Set());
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const tone = VERDICT_TONE[report.verdict];
  const counts = report.deterministicFlags.reduce(
    (acc, f) => ({ ...acc, [f.status]: acc[f.status] + 1 }),
    { PASS: 0, WARNING: 0, BLOCKER: 0 } as Record<RuleStatus, number>,
  );
  const total = report.actionChecklist.length;

  const toggle = (n: number) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });

  const copyReport = async () => {
    if (await copyText(reportToMarkdown(report, done))) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const copyLink = async () => {
    if (await copyText(getShareUrl())) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    }
  };

  const downloadChecklist = () => {
    const blob = new Blob([checklistToMarkdown(report, done)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `permitclear-checklist-${report.fileSlug}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-5">
      <AuditBar audit={report.audit} />
      {/* Verdict ------------------------------------------------------------------ */}
      <motion.article
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.34, ease: EASE_OUT }}
        className="overflow-hidden rounded-2xl border border-hairline bg-card"
      >
        <div className="h-1.5" style={{ backgroundColor: tone.color }} />
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_280px]">
          <div className="min-w-0">
            <p className="text-[13px] text-muted">
              {report.verdict === "LIKELY ALLOWED" ? report.allowedNote : tone.note}
              {report.analysisMode === "GENERIC_ENGINE" ? ` · ${report.jurisdictionName}` : ""}
            </p>
            <h2 className="mt-1 text-[clamp(1.75rem,4vw,2.6rem)] font-semibold leading-[1.05] tracking-[-0.025em]" style={{ color: tone.color }}>
              {report.verdict}
            </h2>
            <p className="mt-4 max-w-[68ch] text-[15.5px] leading-relaxed text-ink">{nb(report.plainEnglishSummary)}</p>
            <p className="mt-4 max-w-[68ch] text-[13.5px] leading-relaxed text-ink-2">
              <span className="font-medium text-ink">Timeline: </span>
              {report.estimatedTimeline}
            </p>
            {report.limits?.length ? (
              <details className="mt-4 max-w-[68ch] rounded-lg border border-hairline bg-canvas/50 px-3.5 py-2.5 text-[13px] text-ink-2" data-testid="screen-limits">
                <summary className="cursor-pointer font-medium text-ink">What this screen cannot check on your lot</summary>
                <ul className="mt-2 grid list-disc gap-1 pl-5">
                  {report.limits.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <p className="mt-2 text-[12.5px] text-muted">
                  &ldquo;Likely allowed&rdquo; is the strongest answer a screen can give. A survey, a designer and the county&apos;s review settle the rest.
                </p>
              </details>
            ) : null}
          </div>
          <aside className="grid content-start gap-4 rounded-xl p-4 ring-1 ring-hairline" style={{ backgroundColor: tone.tint }}>
            <div>
              <div className="flex items-baseline justify-between text-[12.5px] text-ink-2">
                <span title="How complete and checkable your inputs are, not the odds of approval">Screen confidence</span>
                <span className="font-mono text-[20px] font-semibold text-ink tabular">
                  <CountUp value={report.confidenceScore} suffix="%" />
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
                <motion.div
                  className="h-full origin-left rounded-full"
                  style={{ backgroundColor: tone.color }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: report.confidenceScore / 100 }}
                  transition={{ duration: 0.65, delay: 0.12, ease: EASE_OUT }}
                />
              </div>
              <p className="mt-2 text-[11.5px] leading-snug text-ink-2">{nb(report.confidenceReason)}</p>
            </div>
            <dl className="grid gap-1.5 text-[12.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Rules</dt>
                <dd className="font-mono text-ink tabular">
                  <span className="text-[#047857]">{counts.PASS} pass</span>, <span className="text-[#B45309]">{counts.WARNING} warn</span>,{" "}
                  <span className="text-[#BE123C]">{counts.BLOCKER} block</span>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Dataset</dt>
                <dd className="font-mono text-ink">v{report.dataset.datasetVersion}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Effective</dt>
                <dd className="font-mono text-ink">{report.dataset.effectiveDate}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Mode</dt>
                <dd className="text-right font-medium text-ink">
                  {report.analysisMode === "GEMINI_ENRICHED"
                    ? `Rules + ${report.geminiModel ?? "Gemini"}`
                    : report.analysisMode === "GENERIC_ENGINE"
                      ? "Generic rule engine"
                      : "Rule engine only"}
                </dd>
              </div>
            </dl>
            {report.modeReason ? <p className="text-[11.5px] leading-snug text-muted">{report.modeReason}</p> : null}
          </aside>
        </div>
      </motion.article>

      <SoftCostStrip s={report.softCostSummary} />
      {report.projectBudget ? <ProjectBudgetCard b={report.projectBudget} /> : null}

      <motion.div variants={cascade} initial="hidden" animate="show" className="grid gap-5">
        {/* 1. Deterministic rule audit ------------------------------------------- */}
        <motion.section variants={item} className="rounded-2xl border border-hairline bg-card" aria-labelledby="audit-h">
          <header className="flex flex-wrap items-baseline gap-x-3 border-b border-hairline px-5 py-3.5 sm:px-6">
            <h3 id="audit-h" className="text-[15px] font-semibold">
              Deterministic rule audit
            </h3>
            <p className="text-[12.5px] text-muted">{report.dataset.ordinance}</p>
          </header>
          <motion.ul variants={pillList} className="divide-y divide-hairline">
            {report.deterministicFlags.map((f) => (
              <motion.li variants={pill} key={f.ruleId + f.label} className="grid gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[92px_72px_1fr] sm:px-6 lg:grid-cols-[92px_72px_1fr_minmax(0,300px)]">
                <span className={`inline-flex h-6 w-fit items-center rounded-md px-2 font-mono text-[11px] font-semibold ring-1 ${STATUS_STYLE[f.status]}`}>{f.status}</span>
                <span className="font-mono text-[12px] leading-6 text-muted">{f.ruleId}</span>
                <span className="text-[13.5px] leading-6 text-ink">{nb(f.label)}</span>
                <span className="font-mono text-[11.5px] leading-6 text-ink-2 sm:col-start-3 lg:col-start-auto lg:text-right">{f.citation}</span>
              </motion.li>
            ))}
          </motion.ul>
        </motion.section>

        {/* 2. Hidden traps ---------------------------------------------------------- */}
        {report.hiddenTraps.length > 0 ? (
          <motion.section variants={item} aria-labelledby="traps-h">
            <h3 id="traps-h" className="mb-3 text-[15px] font-semibold">
              Hidden bureaucratic traps
            </h3>
            <motion.div variants={trapList} className="grid gap-3 md:grid-cols-2">
              {report.hiddenTraps.map((t) => (
                <motion.article
                  key={t.title}
                  variants={trap}
                  whileHover={{
                    y: -3,
                    borderColor: "rgba(217,119,6,0.55)",
                    boxShadow: "0 14px 30px -18px rgba(15,23,42,0.30)",
                    transition: { duration: 0.16, ease: EASE_OUT },
                  }}
                  style={{ borderColor: "#E2E8F0" }}
                  className="flex flex-col rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                >
                  <h4 className="text-[14.5px] font-semibold leading-snug">{t.title}</h4>
                  <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-ink-2">{t.explanation}</p>
                  <div className="mt-3 grid gap-1 border-t border-dashed border-hairline pt-3 text-[12px]">
                    <p className="font-mono text-muted">{t.ruleCitation}</p>
                    <p className="font-medium text-[#B45309]">{t.estimatedCostImpact}</p>
                  </div>
                </motion.article>
              ))}
            </motion.div>
          </motion.section>
        ) : null}

        {/* 3. Action checklist ------------------------------------------------------ */}
        <motion.section variants={item} className="rounded-2xl border border-hairline bg-card" aria-labelledby="check-h">
          <header className="border-b border-hairline px-5 py-3.5 sm:px-6">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="check-h" className="text-[15px] font-semibold">
                Permit checklist, in filing order
              </h3>
              <span className="font-mono text-[12px] text-muted tabular">
                {done.size}/{total} done
              </span>
            </div>
            <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-hairline">
              <motion.div
                className="h-full origin-left rounded-full bg-pass"
                initial={false}
                animate={{ scaleX: total ? done.size / total : 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
              />
            </div>
          </header>
          <ol className="divide-y divide-hairline">
            {report.actionChecklist.map((s) => {
              const isDone = done.has(s.stepNumber);
              return (
                <li key={s.stepNumber}>
                  <button
                    type="button"
                    onClick={() => toggle(s.stepNumber)}
                    aria-pressed={isDone}
                    className="grid w-full grid-cols-[28px_1fr] gap-3 px-5 py-4 text-left transition-colors hover:bg-canvas/60 sm:px-6"
                  >
                    <span
                      className={`mt-0.5 grid size-6 place-items-center rounded-full border transition-colors ${
                        isDone ? "border-pass bg-pass text-white" : "border-[#CBD5E1] text-muted"
                      }`}
                    >
                      <AnimatePresence mode="popLayout" initial={false}>
                        {isDone ? (
                          <motion.span
                            key="check"
                            initial={{ scale: 0.7 }}
                            animate={{ scale: [0.7, 1.15, 1] }}
                            exit={{ scale: 0.7, opacity: 0 }}
                            transition={{ duration: 0.24, ease: EASE_OUT }}
                          >
                            <Check className="size-3.5" strokeWidth={3} aria-hidden />
                          </motion.span>
                        ) : (
                          <motion.span key="num" className="font-mono text-[11px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                            {s.stepNumber}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                    <span className={`min-w-0 transition-opacity duration-200 ${isDone ? "opacity-55" : ""}`}>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-white">{s.agency}</span>
                        <span className={`text-[14px] font-medium text-ink ${isDone ? "line-through decoration-ink/50" : ""}`}>{s.action}</span>
                      </span>
                      <span className="mt-2 grid gap-x-6 gap-y-1 text-[12.5px] text-ink-2 sm:grid-cols-[1fr_auto]">
                        <span>
                          <span className="text-muted">Bring: </span>
                          {s.requiredFormOrDoc}
                        </span>
                        <span className="font-mono text-ink tabular sm:text-right">{s.estimatedFee}</span>
                      </span>
                      <span className="mt-1.5 block text-[12.5px] italic text-muted">{s.proTip}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </motion.section>

        {/* 4. Inspector questions + export ------------------------------------------ */}
        <motion.section variants={item} className="rounded-2xl border border-hairline bg-card p-5 sm:p-6" aria-labelledby="q-h">
          <h3 id="q-h" className="flex items-center gap-2 text-[15px] font-semibold">
            <HelpCircle className="size-4 text-muted" aria-hidden />
            Ask the inspector
          </h3>
          <ol className="mt-3 grid gap-2.5">
            {report.questionsToAskInspector.map((q, i) => (
              <li key={q} className="grid grid-cols-[22px_1fr] gap-2 text-[14px] leading-relaxed">
                <span className="font-mono text-[12px] leading-[22px] text-muted">{i + 1}.</span>
                <span>{q}</span>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-hairline pt-4">
            <MorphButton done={copied} onClick={copyReport} icon={<ClipboardCopy className="size-4" aria-hidden />} label="Copy Markdown Report" doneLabel="Copied!" />
            <MorphButton done={linkCopied} onClick={copyLink} icon={<Link2 className="size-4" aria-hidden />} label="Copy Shareable Link" doneLabel="Link Copied!" />
            <motion.button
              type="button"
              onClick={downloadChecklist}
              {...PRESS}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-ink-2"
            >
              <Download className="size-4" aria-hidden /> Download Checklist (.md)
            </motion.button>
          </div>
        </motion.section>

        {report.unverified.length || report.disclaimer ? (
          <motion.section variants={item} className="rounded-2xl border border-dashed border-hairline px-5 py-4 sm:px-6" aria-label="Ruleset caveats">
            {report.unverified.length ? (
              <>
                <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-muted">Not verified against the primary text</p>
                <ul className="mt-2 grid gap-1.5 text-[12.5px] leading-snug text-ink-2">
                  {report.unverified.map((u) => (
                    <li key={u.path}>
                      <span className="font-mono text-[11.5px] break-all">{u.path}</span>: {u.reason}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {report.disclaimer ? <p className={`text-[12.5px] leading-relaxed text-muted ${report.unverified.length ? "mt-3" : ""}`}>{report.disclaimer}</p> : null}
          </motion.section>
        ) : null}
      </motion.div>
    </div>
  );
}

/** Top-of-results bar: the ruleset the run used and the printable audit. Shared with the generic results. */
export function AuditBar({ audit }: { audit: AuditData }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-hairline bg-card px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 text-[13px] leading-snug">
        <p className="font-semibold text-ink">Pre-Filing Zoning &amp; Sequence Audit Sheet</p>
        <p className="mt-0.5 font-mono text-[11.5px] text-muted">
          {audit.jurisdictionId} v{audit.rulesetVersion} · {audit.rows.length} rule{audit.rows.length === 1 ? "" : "s"} · {audit.sequence.length} filing step{audit.sequence.length === 1 ? "" : "s"} ·{" "}
          {audit.precedents.length} matching ruling{audit.precedents.length === 1 ? "" : "s"}
        </p>
      </div>
      <div className="sm:ml-auto">
        <ExportAuditButton audit={audit} />
      </div>
    </div>
  );
}
