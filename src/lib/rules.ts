import rulesJson from "@data/moco-adu-rules.json";
import type { Municipality, ZoneId } from "./types";

interface UsdRange {
  low: number;
  high: number;
}

interface ZoneRules {
  label: string;
  minLotSizeSqFt: number;
  minLotSizeForDetachedAduSqFt: number;
  maxLotCoveragePct: number;
  detachedAdu: { sideSetbackFt: number; rearSetbackFt: number; maxHeightFt: number; frontSetbackRule: string };
  estateZone: boolean;
  citations: { lotSize: string; coverage: string; setbacks: string };
}

interface CarveOut {
  label: string;
  zoningAuthority: string;
  permitAuthority: string;
  rentalLicensing: string;
  /** NONE | FULL | PARTIAL */
  carveOut: string;
  citation?: string;
  note?: string;
}

/** The shape of data/moco-adu-rules.json. Kept explicit so a dataset edit that breaks the schema fails the build. */
export interface MocoAduRules {
  datasetId: string;
  schemaVersion: string;
  datasetVersion: string;
  title: string;
  jurisdiction: string;
  ordinance: string;
  enactedDate: string;
  effectiveDate: string;
  supersedes: string;
  verification: {
    status: string;
    lastReviewed: string;
    notes: string[];
    sources: { label: string; url: string }[];
    disclaimer: string;
  };
  legislativeHistory: {
    ordinance20_36: { zta: string; introduced: string; enacted: string; effective: string; status: string };
    bill41_26: {
      subject: string;
      councilPassed: string;
      councilVote: string;
      vetoed: string;
      vetoOverridden: string;
      overrideVote: string;
      status: string;
      effectiveDate: string | null;
      effectiveDateNote: string;
    };
  };
  floorArea: {
    ruleId: string;
    label: string;
    maxPercentOfPrimaryDwelling: number;
    absoluteCapSqFt: number | null;
    legacyAbsoluteCapSqFt: number;
    legacyPercentOfPrimaryDwelling: number;
    legacyCapRemoved: boolean;
    appliesTo: string[];
    measurement: string;
    citation: string;
    severityIfExceeded: string;
    curable: boolean;
  };
  zones: Record<ZoneId, ZoneRules>;
  lotCoverage: { ruleId: string; method: string; warningMarginPctPoints: number };
  setbacks: {
    ruleId: string;
    basis: string;
    tightLotRatio: number;
    garageConversion: {
      ruleId: string;
      issue: string;
      typicalLegacySetbackFt: number;
      citation: string;
      variance: { agency: string; filingFeeUsd: number; typicalTimelineWeeks: number[] };
    };
  };
  fireSuppression: {
    ruleId: string;
    standard: string;
    requiredFor: string[];
    notRequiredFor: string[];
    citation: string;
    severityIfMissing: string;
    curable: boolean;
    estimatedCostUsd: UsdRange;
    relatedWsscImpact: string;
  };
  licensing: {
    ruleId: string;
    sequence: string;
    summary: string;
    dhcaClass3: {
      name: string;
      agency: string;
      feeUsd: number;
      citation: string;
      ownerOccupancyRequired: boolean;
      ownerOccupancyNote: string;
      feeWaivedForAffordable: boolean;
    };
    yardSignNotice: { days: number; agency: string; requirement: string; citation: string };
    dpsBuildingPermit: {
      agency: string;
      prerequisites: string[];
      estimatedFeeUsd: UsdRange;
      reviewWeeks: number[];
      citation: string;
    };
  };
  parking: {
    ruleId: string;
    requiredSpacesOutsideTransitArea: number;
    transitExemption: { radiusMiles: number; qualifyingStations: string; result: string; citation: string };
    garageConversionReplacement: { ruleId: string; issue: string; estimatedCostUsd: UsdRange };
  };
  wellSeptic: {
    ruleId: string;
    appliesToZones: string[];
    status: string;
    label: string;
    agency: string;
    citation: string;
    estimatedCostUsd: UsdRange;
    expansionCostUsd: UsdRange;
    costNote: string;
  };
  confidenceModel: {
    description: string;
    base: number;
    min: number;
    max: number;
    adjustments: { id: string; points: number; when: string; reason: string }[];
    overrides: { id: string; score: number; when: string; reason: string }[];
  };
  utilities: { ruleId: string; agency: string; detachedServiceReview: string; estimatedCostUsd: UsdRange; citation: string };
  municipalCarveOuts: { ruleId: string } & Record<Municipality, CarveOut>;
  ownerOccupancy: { ruleId: string; required: boolean; removedBy: string; citation: string };
  ownershipCap: { ruleId: string; maxAdusPerOwner: number; severityIfExceeded: string; curable: boolean; citation: string };
  affordabilityFeeWaiver: {
    ruleId: string;
    termYears: number;
    maxAmiPct: number;
    commitment: string;
    waivedFees: string[];
    notWaived: string[];
    citation: string;
  };
  softCostSummary: {
    estimate: boolean;
    basis: string;
    dpsPermitTypicalUsd: number;
    wsscReviewTypicalUsd: number;
    wsscReviewLabel: string;
    designRevisionAvoidedUsd: UsdRange;
    designRevisionNote: string;
    designRuleIds: string[];
  };
}

// `satisfies` checks the JSON against the schema at build time without widening it.
export const RULES: MocoAduRules = rulesJson satisfies MocoAduRules;
