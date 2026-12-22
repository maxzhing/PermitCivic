import mocoRuleset from "@/data/rulesets/md-montgomery-county.json";
import type { Municipality, ZoneId } from "./types";

interface UsdRange {
  low: number;
  high: number;
}

export interface SetbackIncrease {
  aboveFt: number;
  extraFtPerFtOver?: number;
  extraFtPer2FtOver?: number;
}

interface ZoneRules {
  label: string;
  minLotSizeSqFt: number;
  maxLotCoveragePct: number;
  /** Accessory-structure standards, which an ADU must meet under Ord. 20-36. */
  detachedAdu: {
    sideSetbackFt: number;
    rearSetbackFt: number;
    maxHeightFt: number;
    frontSetbackFt: number;
    frontSetbackRule: string;
    /** Side and rear setbacks grow with height above `aboveFt`. null where the zone sets no such rule. */
    heightSetbackIncrease: SetbackIncrease | null;
    /** A side or rear setback grows with the length of the wall along that lot line. */
    lengthSetbackIncrease: SetbackIncrease | null;
    footprintCap: { pctOfMainFootprint: number; orSqFt: number; appliesToAdu: boolean };
    cornerLot: { rearWhereAbuttingLotFrontsSideStreetFt: number; sideStreetWhereAbuttingLotFrontsFt: number; sideStreetOtherwiseFt: number } | null;
    verified: boolean;
    source: string;
    sourceUrl: string | null;
  };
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

/** The shape of the `extensions.mocoBenchmark` block of src/data/rulesets/md-montgomery-county.json. Kept explicit so a dataset edit that breaks the schema fails the build. */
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
      expectedEffectiveDate: string;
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
    minimumsNote: string;
    tightLotRatio: number;
    garageConversion: {
      ruleId: string;
      issue: string;
      typicalLegacySetbackFt: number;
      citation: string;
      preexistingException: { builtBefore: string; conditions: string; citation: string };
      variance: { agency: string; filingFeeUsd: number; signFeeUsd: number; signRefundUsd: number; typicalTimelineWeeks: number[]; timelineBasis: string; citation: string };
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
    attachedRule: string;
    garageNote: string;
  };
  licensing: {
    ruleId: string;
    sequence: string;
    summary: string;
    dhcaClass3: {
      name: string;
      agency: string;
      feeUsd: number;
      /** Takoma Park issues its own rental license, so DHCA charges only filing and sign. */
      takomaParkFeeUsd: number;
      citation: string;
      ownerOccupancyRequired: boolean;
      ownerOccupancyNote: string;
      feeWaivedForAffordable: boolean;
      feeBreakdown: { filingUsd: number; signUsd: number; annualLicenseUsd: number };
    };
    yardSignNotice: { days: number; agency: string; requirement: string; citation: string };
    dpsBuildingPermit: {
      agency: string;
      prerequisites: string[];
      reviewWeeks: number[];
      citation: string;
      feeSchedule: {
        label: string;
        url: string;
        /** First 5,000 sq ft. */
        newPerSqFt: number;
        newOver5000PerSqFt: number;
        newFilingMinUsd: number;
        additionPerSqFt: number;
        alterationPerSqFt: number;
        addAlterFilingMinUsd: number;
        filingPctOfPermit: number;
        note: string;
      };
    };
  };
  parking: {
    ruleId: string;
    requiredSpacesOutsideTransitArea: number;
    transitExemption: { radiusMiles: number; qualifyingStations: string; result: string; citation: string };
    garageConversionReplacement: { ruleId: string; issue: string; estimatedCostUsd: UsdRange };
    waiver: string;
    noExistingParkingNote: string;
  };
  wellSeptic: {
    ruleId: string;
    appliesToZones: string[];
    status: string;
    label: string;
    labelAttached: string;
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
  municipalCarveOuts: { ruleId: string; otherTowns: { names: string[]; note: string } } & Record<Municipality, CarveOut>;
  drainage: { detachedAdu: string; addition: string; citation: string };
  infillCoverage: { note: string; citation: string };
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
  useStandards: {
    oneAduPerLot: string;
    noShortTermRental: string;
    occupancy: string;
    detachedHouseOnly: string;
    entrance: string;
    basementCeiling: string;
    citation: string;
  };
  projectBudget: {
    note: string;
    lines: {
      id: string;
      label: string;
      low?: number;
      high?: number;
      perSqFt?: number[];
      appliesTo: string[];
      basis: string;
    }[];
    sources: { label: string; url: string }[];
  };
  timeline: {
    designWeeks: number[];
    designBasis: string;
    dhcaWeeks: number[];
    dhcaBasis: string;
    constructionMonths: Record<"DETACHED" | "ATTACHED" | "GARAGE_CONVERSION", number[]>;
    constructionBasis: string;
    licenseWeeks: number[];
    licenseBasis: string;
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

// `satisfies` checks the JSON against the schema at build time without widening it. The detailed
// benchmark data lives in the unified ruleset file's `extensions.mocoBenchmark`, so the county
// rules have one source; the unified top-level fields restate the values the generic schema needs.
export const RULES: MocoAduRules = mocoRuleset.extensions.mocoBenchmark satisfies MocoAduRules;

// The unified fields must agree with the benchmark block. A disagreement fails the build.
(function assertUnifiedMatchesBenchmark() {
  const u = mocoRuleset;
  const fail = (what: string) => {
    throw new Error(`md-montgomery-county.json: unified ${what} disagrees with extensions.mocoBenchmark`);
  };
  if (u.rulesetVersion !== RULES.datasetVersion) fail("rulesetVersion");
  if (u.ordinance.effectiveDate !== RULES.effectiveDate || u.ordinance.enactedDate !== RULES.enactedDate) fail("ordinance dates");
  if (u.floorAreaRules.maxPctOfPrimary !== RULES.floorArea.maxPercentOfPrimaryDwelling) fail("floorAreaRules.maxPctOfPrimary");
  if (u.floorAreaRules.hardCapSqFt !== RULES.floorArea.absoluteCapSqFt) fail("floorAreaRules.hardCapSqFt");
  for (const [id, z] of Object.entries(RULES.zones)) {
    const uz = (u.zones as Record<string, (typeof u.zones)["R-60"]>)[id];
    if (
      !uz ||
      uz.minLotSqFt !== z.minLotSizeSqFt ||
      uz.maxLotCoveragePct !== z.maxLotCoveragePct ||
      uz.sideSetbackFt !== z.detachedAdu.sideSetbackFt ||
      uz.rearSetbackFt !== z.detachedAdu.rearSetbackFt ||
      uz.maxHeightFt !== z.detachedAdu.maxHeightFt
    )
      fail(`zones.${id}`);
  }
  const [low, high] = u.fireSuppression.estimatedCostRange;
  if (low !== RULES.fireSuppression.estimatedCostUsd.low || high !== RULES.fireSuppression.estimatedCostUsd.high) fail("fireSuppression");
  if (u.parking.transitExemptRadiusMiles !== RULES.parking.transitExemption.radiusMiles) fail("parking");
  if (u.licensingAndSequence.ownerOccupancyRequired !== RULES.ownerOccupancy.required) fail("ownerOccupancyRequired");
  if (u.licensingAndSequence.maxAdusPerOwner !== RULES.ownershipCap.maxAdusPerOwner) fail("maxAdusPerOwner");
  if (u.licensingAndSequence.steps[0]?.feeUsd !== RULES.licensing.dhcaClass3.feeUsd) fail("DHCA fee");
  if (u.licensingAndSequence.steps[1]?.waitDays !== RULES.licensing.yardSignNotice.days) fail("sign notice days");
  if (u.parking.transitLabel !== RULES.parking.transitExemption.qualifyingStations) fail("parking stations");
  if (u.affordabilityWaiver.maxAmiPct !== RULES.affordabilityFeeWaiver.maxAmiPct || u.affordabilityWaiver.termYears !== RULES.affordabilityFeeWaiver.termYears)
    fail("affordabilityWaiver");
})();
