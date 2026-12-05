import { softCostsToMarkdown } from "./softCosts";
import { ADU_TYPE_LABELS, MUNICIPALITY_LABELS, type AnalysisResponse } from "./types";

const STATUS_MARK = { PASS: "PASS", WARNING: "WARNING", BLOCKER: "BLOCKER" } as const;

/** Full report as Markdown, for the clipboard. */
export function reportToMarkdown(r: AnalysisResponse, done: ReadonlySet<number> = new Set()): string {
  const i = r.inputs;
  const lines = [
    `# PermitClear diagnostic: ${r.verdict}`,
    "",
    `**Project:** ${i.sqft.toLocaleString("en-US")} sq ft ${ADU_TYPE_LABELS[i.aduType]}, ${i.zone}, ${MUNICIPALITY_LABELS[i.municipality]}`,
    `**Owner:** ${i.existingAdusOwned} ADU(s) already owned; affordable commitment (≤65% AMI, 10 yrs): ${i.affordableCommitment ? "yes" : "no"}`,
    `**Dataset:** ${r.dataset.ordinance}, effective ${r.dataset.effectiveDate} (v${r.dataset.datasetVersion})`,
    `**Source document:** ${r.documentTitle}`,
    `**Analysis mode:** ${r.analysisMode === "GEMINI_ENRICHED" ? `Deterministic engine + Gemini enrichment (${r.geminiModel ?? "Gemini"})` : "Deterministic engine"}`,
    `**Confidence:** ${r.confidenceScore}% (${r.confidenceReason})`,
    "",
    "## Summary",
    r.plainEnglishSummary,
    "",
    `**Estimated timeline:** ${r.estimatedTimeline}`,
    "",
    ...softCostsToMarkdown(r.softCostSummary),
    "## Rule audit",
    "| Rule | Status | Finding | Citation |",
    "| --- | --- | --- | --- |",
    ...r.deterministicFlags.map((f) => `| ${f.ruleId} | ${STATUS_MARK[f.status]} | ${esc(f.label)} | ${esc(f.citation)} |`),
    "",
    "## Hidden bureaucratic traps",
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
    `_Generated ${r.generatedAt} by PermitClear. Not legal advice; confirm with the issuing agency._`,
  ];
  return lines.join("\n");
}

/** The action checklist alone, as a task list. */
export function checklistToMarkdown(r: AnalysisResponse, done: ReadonlySet<number> = new Set(), level = 1): string {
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
