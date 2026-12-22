import { softCostsToMarkdown } from "./softCosts";
import type { ReportView } from "./types";

const STATUS_MARK = { PASS: "PASS", WARNING: "WARNING", BLOCKER: "BLOCKER", ASK: "ASK" } as const;

/** Full report as Markdown, for the clipboard. */
export function reportToMarkdown(r: ReportView, done: ReadonlySet<number> = new Set()): string {
  const lines = [
    `# PermitClear diagnostic: ${r.verdict}`,
    "",
    ...r.projectLines,
    `**Dataset:** ${r.dataset.ordinance}, effective ${r.dataset.effectiveDate} (v${r.dataset.datasetVersion})`,
    ...(r.documentTitle ? [`**Source document:** ${r.documentTitle}`] : []),
    `**Analysis mode:** ${
      r.analysisMode === "GEMINI_ENRICHED"
        ? `Rule check + AI summary (${r.geminiModel ?? "Gemini"})`
        : r.analysisMode === "GENERIC_ENGINE"
          ? "Rule check"
          : r.analysisMode === "STATE_LAW"
            ? "State law check"
            : "Rule check"
    }`,
    ...(r.confidenceScore === null ? [] : [`**Screen confidence:** ${r.confidenceScore}% (${r.confidenceReason})`]),
    "",
    "## Summary",
    r.plainEnglishSummary,
    "",
    `**Estimated timeline:** ${r.estimatedTimeline}`,
    "",
    ...(r.softCostSummary ? softCostsToMarkdown(r.softCostSummary) : []),
    ...(r.projectBudget
      ? [
          "## Whole-project budget (planning ranges)",
          "| Item | Range | Basis |",
          "| --- | --- | --- |",
          ...r.projectBudget.lines.map((l) => `| ${esc(l.label)}${l.largest ? " (largest cost)" : ""} | ${money(l.lowUsd, l.highUsd)} | ${esc(l.basis)} |`),
          `| **Planning total** | **${money(r.projectBudget.totalLowUsd, r.projectBudget.totalHighUsd)}** | |`,
          "",
          r.projectBudget.note,
          "",
        ]
      : []),
    ...(r.limits?.length ? ["## What this screen cannot check", ...r.limits.map((l) => `- ${l}`), ""] : []),
    "## Rule audit",
    "| Rule | Status | Finding | Citation |",
    "| --- | --- | --- | --- |",
    ...r.deterministicFlags.map((f) => `| ${f.ruleId} | ${STATUS_MARK[f.status]} | ${esc(f.label)}${f.fix ? ` **Fix:** ${esc(f.fix)}` : ""} | ${f.sourceUrl ? `[${esc(f.citation)}](${f.sourceUrl})` : esc(f.citation)} |`),
    "",
    ...(r.hiddenTraps.length ? ["## Easy to miss"] : []),
    ...r.hiddenTraps.flatMap((t) => [
      `### ${t.title}`,
      t.explanation,
      `- Citation: ${t.ruleCitation}`,
      `- Cost impact: ${t.estimatedCostImpact}`,
      "",
    ]),
    checklistToMarkdown(r, done, 2),
    "## Questions to ask the inspector",
    ...r.questionsToAskInspector.map((q, n) => `${n + 1}. ${q}`),
    "",
    ...(r.unverified.length
      ? ["## Not checked against the official text", ...r.unverified.map((u) => `- \`${u.path}\`: ${u.reason}`), ""]
      : []),
    `_Generated ${r.generatedAt} by PermitClear. Not legal advice; confirm with the issuing agency._`,
  ];
  return lines.join("\n");
}

/** The action checklist alone, as a task list. */
export function checklistToMarkdown(r: ReportView, done: ReadonlySet<number> = new Set(), level = 1): string {
  const h = "#".repeat(level);
  const lines = [
    `${h} ADU permit checklist (${r.dataset.ordinance})`,
    "",
    ...r.actionChecklist.flatMap((s) => [
      `- [${done.has(s.stepNumber) ? "x" : " "}] **${s.stepNumber}. ${s.action}** (${s.agency})`,
      `  - Form or document: ${s.requiredFormOrDoc}`,
      `  - Estimated fee: ${s.estimatedFee}`,
      `  - Tip: ${s.proTip}`,
    ]),
    "",
  ];
  return lines.join("\n");
}

const esc = (s: string) => s.replace(/\|/g, "\\|");
const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const money = (lo: number, hi: number) => (Math.round(lo) === Math.round(hi) ? usd(lo) : `${usd(lo)}–${usd(hi)}`);
