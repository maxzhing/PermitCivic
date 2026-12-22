import type { AuditData } from "./audit";
import type { GenericReport } from "./engine/generic";
import type { StateReport } from "./engine/stateLaw";

export type Municipality = "UNINCORPORATED" | "ROCKVILLE" | "GAITHERSBURG" | "TAKOMA_PARK";
export type ZoneId = "R-40" | "R-60" | "R-90" | "R-200" | "RE-1" | "RE-2" | "RE-2C";
export type AduType = "DETACHED" | "ATTACHED" | "GARAGE_CONVERSION";
/** ASK: the rule exists, but this app does not hold the number, or a local office decides. */
export type RuleStatus = "PASS" | "WARNING" | "BLOCKER" | "ASK";
/** Agency badge on a checklist step: DHCA, DPS, WSSC, Municipality in Montgomery County; any short name elsewhere. */
export type Agency = string;

export type Verdict =
  | "LIKELY ALLOWED"
  | "CONDITIONAL / NEEDS VARIANCE"
  | "RESTRICTED"
  | "INSUFFICIENT INFO"
  // Statewide checks: what the law protects, not what a city allows.
  | "PROTECTED BY STATE LAW"
  | "YOUR CITY DECIDES"
  | "NOT IN EFFECT YET"
  | "NOT COVERED";

export interface StructuredInputs {
  municipality: Municipality;
  zone: ZoneId;
  aduType: AduType;
  /** Proposed ADU gross floor area. */
  sqft: number;
  /** Finished floor area of the principal dwelling. */
  primaryDwellingSqFt?: number;
  lotSizeSqFt?: number;
  /** Within 1 mile of a Metrorail, Purple Line or MARC Rail station. */
  nearTransit?: boolean;
  /** An NFPA 13D sprinkler system is in the plans. */
  sprinklersPlanned?: boolean;
  /** Height of a detached ADU or converted garage to the highest point of the roof, in feet. 0 = not entered. */
  aduHeightFt?: number;
  /** Longest wall of the ADU that runs along a side or rear lot line, in feet. 0 = not entered. */
  aduLongestWallFt?: number;
  /** The existing house already has a sprinkler system (an attached ADU then needs one too). */
  houseSprinklered?: boolean;
  /** The garage being converted was legally built before May 31, 2012. */
  garageBuiltBefore2012?: boolean;
  /** Stories in a detached ADU. Omitted: two if taller than 15 ft, otherwise one. */
  aduStories?: 1 | 2;
  /** ADUs the owner already holds in the county (Bill 41-26 caps owners at 2). */
  existingAdusOwned?: number;
  /** Owner commits to rent at or below 65% AMI for 10 years (Bill 41-26 fee waiver). */
  affordableCommitment?: boolean;
}

export interface DeterministicFlag {
  ruleId: string;
  status: RuleStatus;
  label: string;
  citation: string;
  /** Where the cited rule can be read. */
  sourceUrl?: string;
  /** The finding without the rule's name, for views that print the name separately. */
  detail?: string;
  /** The smallest change that would make this rule pass, when there is one. */
  fix?: string;
}

export interface HiddenTrap {
  title: string;
  explanation: string;
  ruleCitation: string;
  estimatedCostImpact: string;
  /** Where the cited rule can be read. */
  sourceUrl?: string;
}

export interface ChecklistStep {
  stepNumber: number;
  action: string;
  agency: Agency;
  requiredFormOrDoc: string;
  estimatedFee: string;
  proTip: string;
}

export interface AnalysisReport {
  verdict: Verdict;
  confidenceScore: number;
  /** How the confidence score was reached, adjustment by adjustment. */
  confidenceReason: string;
  plainEnglishSummary: string;
  estimatedTimeline: string;
  deterministicFlags: DeterministicFlag[];
  hiddenTraps: HiddenTrap[];
  actionChecklist: ChecklistStep[];
  questionsToAskInspector: string[];
  /** Upfront money picture: filing fees, code-mandated hardware, design rework avoided. */
  softCostSummary: SoftCostSummary;
  /** Whole-project budget: design, sitework, construction, fees. null when the ruleset has no budget model. */
  projectBudget?: ProjectBudget | null;
  /** What this screen does not check, shown with every verdict. */
  limits?: string[];
}

export interface BudgetLine {
  label: string;
  lowUsd: number;
  highUsd: number;
  /** Where the range comes from. */
  basis: string;
  /** The single largest line, shown first. */
  largest?: boolean;
}

export interface ProjectBudget {
  lines: BudgetLine[];
  totalLowUsd: number;
  totalHighUsd: number;
  note: string;
  sources: { label: string; url: string }[];
}

export interface FeeLine {
  agency: Agency;
  label: string;
  /** null when another body sets the fee and the dataset has no figure for it. */
  usd: number | null;
  /** Typical figure rather than a published fee. */
  approximate: boolean;
  waived: boolean;
  /** How to show a line with no figure. Defaults to "<label> (city fee)". */
  unknownText?: string;
}

export interface SoftCostSummary {
  filingFees: {
    /** Strip heading. Defaults to "County & utility filing fees". */
    title?: string;
    /** Shown when totalUsd is null. Defaults to "Set by the city". */
    unsetValue?: string;
    lines: FeeLine[];
    /** Sum of the known, non-waived lines; null when no county figure applies (full carve-out). */
    totalUsd: number | null;
    approximate: boolean;
    note: string;
  };
  hardware: {
    /** Shown when the range is null. Defaults to "Set by city code". */
    unsetValue?: string;
    /** null when city code, not the county, decides (full carve-out). */
    lowUsd: number | null;
    highUsd: number | null;
    label: string;
    note: string;
  };
  /** null when the ruleset carries no design-revision estimate. */
  savings: {
    lowUsd: number;
    highUsd: number;
    /** Design-stage rules this run flagged (WARNING or BLOCKER). */
    caughtRuleIds: string[];
    note: string;
  } | null;
}

/** What the engine knows about the source document, for the confidence score. */
export interface DocumentContext {
  charCount: number;
}

export type AnalysisMode = "GEMINI_ENRICHED" | "DETERMINISTIC_ENGINE";

export interface AnalysisResponse extends AnalysisReport {
  analysisMode: AnalysisMode;
  /** Why the response is deterministic-only, when it is. */
  modeReason?: string;
  /** The Gemini model that produced the enrichment, when one did. */
  geminiModel?: string;
  dataset: { datasetVersion: string; ordinance: string; effectiveDate: string };
  inputs: Required<StructuredInputs>;
  documentTitle: string;
  generatedAt: string;
  /** The printable Pre-Filing Zoning & Sequence Audit Sheet for this run. */
  audit: AuditData;
  /** Ruleset values not verified against the primary text. */
  unverified?: { path: string; reason: string }[];
  disclaimer?: string;
}

/** /api/analyze response for jurisdictions on the generic engine. */
export type GenericAnalysisResponse = GenericReport & { analysisMode: "GENERIC_ENGINE"; audit: AuditData };

/** /api/analyze response for statewide checks. */
export type StateAnalysisResponse = StateReport & { analysisMode: "STATE_LAW"; audit: AuditData };

/**
 * What the results report renders. Both engines map to it (src/lib/reportView.ts), so every
 * jurisdiction gets the same verdict card, confidence score, cost strip, traps, checklist,
 * questions and exports.
 */
export interface ReportView extends Omit<AnalysisReport, "confidenceScore" | "softCostSummary"> {
  /** null for statewide checks, which have no local numbers to be confident about. */
  confidenceScore: number | null;
  /** null for statewide checks: fees are set locally. */
  softCostSummary: SoftCostSummary | null;
  analysisMode: AnalysisMode | "GENERIC_ENGINE" | "STATE_LAW";
  modeReason?: string;
  geminiModel?: string;
  jurisdictionName: string;
  /** Note under the verdict when it is LIKELY ALLOWED, e.g. "Fits the county rules as proposed". */
  allowedNote: string;
  dataset: { datasetVersion: string; ordinance: string; effectiveDate: string };
  /** Markdown header lines describing the project. */
  projectLines: string[];
  documentTitle: string | null;
  /** File-name part for the checklist download, e.g. "r-60-detached". */
  fileSlug: string;
  generatedAt: string;
  audit: AuditData;
  /** Ruleset values not verified against the primary text. */
  unverified: { path: string; reason: string }[];
  disclaimer: string | null;
}

export interface ExtractResult {
  text: string;
  pageCount: number;
  charCount: number;
  needsLocalOCR: boolean;
  title: string;
  source: "sample" | "upload";
}

export const MUNICIPALITY_LABELS: Record<Municipality, string> = {
  UNINCORPORATED: "Bethesda / Silver Spring (Unincorporated MoCo)",
  ROCKVILLE: "City of Rockville",
  GAITHERSBURG: "City of Gaithersburg",
  TAKOMA_PARK: "City of Takoma Park",
};

export const ADU_TYPE_LABELS: Record<AduType, string> = {
  DETACHED: "Detached Backyard ADU",
  ATTACHED: "Attached / Basement ADU",
  GARAGE_CONVERSION: "Garage Conversion",
};

/** Mid-sentence form of the structure type. */
export const ADU_TYPE_PHRASES: Record<AduType, string> = {
  DETACHED: "detached backyard ADU",
  ATTACHED: "attached or basement ADU",
  GARAGE_CONVERSION: "garage conversion",
};

export const ZONES: readonly ZoneId[] = ["R-40", "R-60", "R-90", "R-200", "RE-1", "RE-2", "RE-2C"];
export const LOCAL_OCR_THRESHOLD = 100;
