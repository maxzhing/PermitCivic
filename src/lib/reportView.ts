import type { HouseForm } from "./engine/generic";
import { ADU_TYPE_LABELS, MUNICIPALITY_LABELS, type AnalysisResponse, type GenericAnalysisResponse, type ReportView } from "./types";

/**
 * Both engines map to one ReportView, so every jurisdiction gets the same results report:
 * verdict, confidence score, timeline, cost strip, rule audit, traps, checklist, questions,
 * Markdown export, shareable link and printed audit sheet.
 */

// Kept here rather than imported from the engine, which loads every ruleset and stays on the server.
const HOUSE_FORM_LABELS: Record<HouseForm, string> = { DETACHED: "Detached house", SEMI_DETACHED: "Semi-detached house", ROW: "Row house" };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const n = (v: number) => v.toLocaleString("en-US");

export function mocoReportView(r: AnalysisResponse): ReportView {
  const i = r.inputs;
  return {
    ...r,
    jurisdictionName: r.audit.jurisdictionName,
    allowedNote: "Meets the county's zoning standards on the numbers entered",
    projectLines: [
      `**Project:** ${n(i.sqft)} sq ft ${ADU_TYPE_LABELS[i.aduType]}, ${i.zone}, ${MUNICIPALITY_LABELS[i.municipality]}`,
      `**Owner:** ${i.existingAdusOwned} ADU(s) already owned; affordable commitment (≤65% AMI, 10 yrs): ${i.affordableCommitment ? "yes" : "no"}`,
    ],
    documentTitle: r.documentTitle,
    fileSlug: `${slug(i.zone)}-${slug(i.aduType)}`,
    unverified: r.unverified ?? [],
    disclaimer: r.disclaimer ?? null,
  };
}

export function genericReportView(r: GenericAnalysisResponse): ReportView {
  const i = r.inputs;
  return {
    verdict: r.verdict,
    confidenceScore: r.confidenceScore,
    confidenceReason: r.confidenceReason,
    plainEnglishSummary: r.plainEnglishSummary,
    estimatedTimeline: r.estimatedTimeline,
    deterministicFlags: r.deterministicFlags,
    hiddenTraps: r.hiddenTraps,
    actionChecklist: r.actionChecklist,
    questionsToAskInspector: r.questionsToAskInspector,
    softCostSummary: r.softCostSummary,
    projectBudget: r.projectBudget ?? null,
    limits: r.limits ?? [],
    analysisMode: r.analysisMode,
    jurisdictionName: r.jurisdictionName,
    allowedNote: `Meets the ${r.jurisdictionName} rules on the numbers entered`,
    dataset: { datasetVersion: r.rulesetVersion, ordinance: r.ordinanceCode, effectiveDate: r.effectiveDate },
    projectLines: [
      `**Project:** ${n(i.aduSqFt)} sq ft ${r.structureLabel.toLowerCase()}, ${i.zone}, ${r.jurisdictionName}`,
      `**Site:** ${HOUSE_FORM_LABELS[i.houseForm].toLowerCase()} of ${n(i.houseSqFt)} sq ft on a ${n(i.lotSqFt)} sq ft lot; owner-occupied: ${
        i.ownerOccupied ? "yes" : "no"
      }; to be rented: ${i.willRent ? "yes" : "no"}`,
    ],
    documentTitle: null,
    fileSlug: `${r.jurisdictionId}-${slug(i.zone)}-${slug(i.aduType)}`,
    generatedAt: r.generatedAt,
    audit: r.audit,
    unverified: r.unverified,
    disclaimer: r.disclaimer,
  };
}
