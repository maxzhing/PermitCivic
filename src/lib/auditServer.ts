import type { AuditData, AuditPrecedent, AuditRuleRow, AuditStep } from "./audit";
import { HOUSE_FORM_LABELS, type GenericReport } from "./engine/generic";
import { matchPrecedents, type PrecedentMatch } from "./precedents";
import { RULES } from "./rules";
import { aduFootprint, requiredSetbacks } from "./deterministicEngine";
import { BENCHMARK_JURISDICTION, rulesetFor } from "./rulesets";
import type { StateReport } from "./engine/stateLaw";
import { STATE_UNIT_LABELS } from "@/types/stateLaw";
import { ADU_TYPE_LABELS, MUNICIPALITY_LABELS, type AnalysisResponse, type StructuredInputs } from "./types";

// Server-side only: imports the rulesets and the precedent file. Client components receive the
// finished AuditData with the analysis response.
import { provenanceText } from "./provenance";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const sqft = (n: number) => `${Math.round(n).toLocaleString("en-US")} sq ft`;
const yes = (b: boolean) => (b ? "Yes" : "No");

function toAuditPrecedents(matches: PrecedentMatch[]): AuditPrecedent[] {
  return matches.map(({ record: r, ruleId, sameZone }) => ({
    caseNumber: r.caseNumber,
    outcome: r.outcome,
    decisionDate: r.decisionDate,
    zone: r.zone,
    ruleId,
    sameZone,
    summary: r.summary,
    holding: r.verbatimHolding ?? "",
    sourceUrl: r.sourceUrl,
    provenance: provenanceText(r),
  }));
}

// ----------------------------------------------------------------------------- Montgomery County

const MOCO_RULE_NAMES: Record<string, string> = {
  "JUR-01": "Zoning and permitting authority",
  "FA-01": "ADU floor area",
  "LOT-01": "Minimum lot area of the zone",
  "HT-01": "Accessory structure height",
  "FP-01": "Accessory building footprint cap",
  "USE-01": "ADU use standards",
  "DRAIN-01": "Drainage plan",
  "COV-01": "Lot coverage",
  "SB-01": "Accessory structure setbacks (minimums)",
  "SB-02": "Garage conversion setback",
  "FIRE-01": "NFPA 13D sprinkler system",
  "LIC-01": "Filing order (DHCA before DPS)",
  "OWN-01": "Owner occupancy",
  "OWN-02": "ADUs per owner",
  "FEE-01": "Affordability fee waiver",
  "PARK-01": "Parking",
  "PARK-02": "Replacement parking (garage conversion)",
  "WELL-SEPTIC-01": "Well and septic capacity",
  "UTIL-01": "WSSC service review",
};

function mocoRow(flag: { ruleId: string; status: AuditRuleRow["status"]; label: string; citation: string }, input: Required<StructuredInputs>): AuditRuleRow {
  const zone = RULES.zones[input.zone];
  let calculated = "See finding";
  let limit = "—";
  switch (flag.ruleId) {
    case "JUR-01":
      calculated = MUNICIPALITY_LABELS[input.municipality];
      limit = "County ADU rules apply in unincorporated areas";
      break;
    case "FA-01": {
      const pct = input.primaryDwellingSqFt > 0 ? (input.sqft / input.primaryDwellingSqFt) * 100 : 0;
      calculated = input.primaryDwellingSqFt > 0 ? `${sqft(input.sqft)} (${pct.toFixed(1)}% of the house)` : sqft(input.sqft);
      limit = `≤ ${RULES.floorArea.maxPercentOfPrimaryDwelling}%${input.primaryDwellingSqFt > 0 ? ` (${sqft((RULES.floorArea.maxPercentOfPrimaryDwelling / 100) * input.primaryDwellingSqFt)})` : ""}; 1,200 sq ft cap repealed`;
      break;
    }
    case "LOT-01":
      calculated = sqft(input.lotSizeSqFt);
      limit = `${sqft(zone.minLotSizeSqFt)} zone minimum`;
      break;
    case "COV-01": {
      const m = flag.label.match(/(\d[\d,.]*%|over 999%)/);
      calculated = m ? m[1]! : "See finding";
      limit = `≤ ${zone.maxLotCoveragePct}%`;
      break;
    }
    case "SB-01": {
      const req = requiredSetbacks(input.zone, aduFootprint(input), input.aduHeightFt, input.aduLongestWallFt);
      calculated = `${req.heightFt} ft tall${req.heightEntered ? "" : " (assumed)"}, ${req.wallFt} ft wall${req.wallEntered ? "" : " (assumed)"}`;
      limit = `≥ ${req.sideFt} ft side / ≥ ${req.rearFt} ft rear (minimums)`;
      break;
    }
    case "HT-01":
      calculated = `${input.aduHeightFt} ft`;
      limit = `≤ ${zone.detachedAdu.maxHeightFt} ft`;
      break;
    case "FP-01":
      calculated = "Detached ADU";
      limit = "Exempt from the accessory footprint cap";
      break;
    case "DRAIN-01":
      calculated = input.aduType === "DETACHED" ? "New detached building" : "Depends on whether you add on";
      limit = "Drainage plan (Code § 8-29B)";
      break;
    case "USE-01":
      calculated = "Not checked by the screen";
      limit = "One ADU per lot; no short-term rental; 2 adults";
      break;
    case "SB-02":
      calculated = input.garageBuiltBefore2012 ? "Built before May 31, 2012" : "Built later or date unknown";
      limit = input.garageBuiltBefore2012 ? "Exception if not enlarged and no new windows toward the neighbor" : "Current setbacks or a variance";
      break;
    case "FIRE-01":
      calculated = input.sprinklersPlanned ? "Sprinklers planned" : "No sprinklers planned";
      limit =
        RULES.fireSuppression.requiredFor.includes(input.aduType) || (input.aduType === "ATTACHED" && input.houseSprinklered)
          ? "NFPA 13D required"
          : "Not required for this type";
      break;
    case "LIC-01":
      calculated = "DHCA application → sign → DHCA preliminary report → DPS permit";
      limit = "DPS needs DHCA's report";
      break;
    case "OWN-01":
      calculated = RULES.ownerOccupancy.required ? "Required today" : "Not required";
      limit = "Bill 41-26 removes it once in effect";
      break;
    case "OWN-02":
      calculated = `${input.existingAdusOwned + 1} ADUs with this one`;
      limit = `≤ ${RULES.ownershipCap.maxAdusPerOwner}`;
      break;
    case "FEE-01":
      calculated = input.affordableCommitment ? "Affordable commitment made" : "No commitment";
      limit = `≤ ${RULES.affordabilityFeeWaiver.maxAmiPct}% AMI for ${RULES.affordabilityFeeWaiver.termYears} years`;
      break;
    case "PARK-01":
      calculated = input.nearTransit ? `Within ${RULES.parking.transitExemption.radiusMiles} mile of a station` : "Outside the transit area";
      limit = `${RULES.parking.requiredSpacesOutsideTransitArea} space beyond ${RULES.parking.transitExemption.radiusMiles} mile of Metrorail, Purple Line or MARC`;
      break;
    case "PARK-02":
      calculated = "Garage space lost";
      limit = "One space for the ADU, plus any the house must keep";
      break;
    case "WELL-SEPTIC-01":
      calculated = `${input.zone} estate zone`;
      limit = input.aduType === "ATTACHED" ? "DPS Well & Septic review" : "Separate septic system and reserve area";
      break;
    case "UTIL-01":
      calculated = ADU_TYPE_LABELS[input.aduType];
      limit = "WSSC service adequacy review";
      break;
  }
  return { ruleId: flag.ruleId, rule: MOCO_RULE_NAMES[flag.ruleId] ?? flag.label, calculated, limit, status: flag.status, citation: flag.citation };
}

function mocoWait(action: string): string {
  if (/notice sign/i.test(action)) return `${RULES.licensing.yardSignNotice.days} days (notice period)`;
  if (/Apply to DPS for the building permit/i.test(action)) {
    const [lo, hi] = RULES.licensing.dpsBuildingPermit.reviewWeeks;
    return `${lo}–${hi} weeks (typical review)`;
  }
  return "";
}

export function buildMocoAudit(report: Omit<AnalysisResponse, "audit">): AuditData {
  const r = rulesetFor(BENCHMARK_JURISDICTION);
  const input = report.inputs;
  const rows = report.deterministicFlags.map((f) => mocoRow(f, input));
  const sequence: AuditStep[] = report.actionChecklist.map((s) => ({
    order: s.stepNumber,
    agency: s.agency,
    action: s.action,
    wait: mocoWait(s.action),
    fee: s.estimatedFee,
    citation: s.agency === "DHCA" ? RULES.licensing.dhcaClass3.citation : s.agency === "DPS" ? RULES.licensing.dpsBuildingPermit.citation : s.agency === "WSSC" ? RULES.utilities.citation : "City code",
  }));
  return {
    jurisdictionId: r.jurisdictionId,
    jurisdictionName: r.jurisdictionName,
    rulesetVersion: r.rulesetVersion,
    ordinance: r.ordinance.code,
    effectiveDate: r.ordinance.effectiveDate,
    lastReviewed: r.ordinance.lastReviewed,
    rulesetUrl: "/data/rulesets/md-montgomery-county.json",
    generatedAt: report.generatedAt,
    verdict: report.verdict,
    summary: report.plainEnglishSummary,
    confidence: { score: report.confidenceScore, reason: report.confidenceReason },
    timeline: report.estimatedTimeline,
    inputs: [
      { label: "Jurisdiction", value: MUNICIPALITY_LABELS[input.municipality] },
      { label: "Zone", value: input.zone },
      { label: "Structure", value: ADU_TYPE_LABELS[input.aduType] },
      { label: "ADU floor area", value: sqft(input.sqft) },
      ...(input.aduType === "DETACHED" ? [{ label: "ADU stories", value: String(input.aduStories) }] : []),
      { label: "Main house", value: sqft(input.primaryDwellingSqFt) },
      { label: "Lot", value: sqft(input.lotSizeSqFt) },
      { label: "Near transit", value: yes(input.nearTransit) },
      { label: "Sprinklers planned", value: yes(input.sprinklersPlanned) },
      { label: "ADUs already owned", value: String(input.existingAdusOwned) },
      { label: "Affordable commitment", value: yes(input.affordableCommitment) },
      { label: "Source document", value: report.documentTitle },
    ],
    rows,
    sequence,
    precedents: toAuditPrecedents(matchPrecedents(rows, input.zone, r.jurisdictionId)),
    unverified: r.verification.unverified.map((u) => `${u.path}: ${u.reason}`),
    disclaimer: `${r.disclaimer} Fee figures: DHCA license ${usd(RULES.licensing.dhcaClass3.feeUsd)}; the DPS building permit fee is computed from the FY2027 schedule; other permits are extra.`,
  };
}

// ----------------------------------------------------------------------------- generic rulesets

export function buildGenericAudit(report: GenericReport): AuditData {
  const r = rulesetFor(report.jurisdictionId);
  const i = report.inputs;
  const detached = i.aduType !== "ATTACHED";
  const accessOption = r.accessoryBuilding?.permanentAccess?.options.find((o) => o.id === i.access);
  const sequence: AuditStep[] = report.sequence.map((s, n) => ({
    order: n + 1,
    agency: s.agency,
    action: s.action,
    wait: s.waitDays !== undefined ? (s.waitDaysMax ? `${s.waitDays}–${s.waitDaysMax} days` : `${s.waitDays} days`) : "",
    fee: report.actionChecklist[n]?.estimatedFee ?? "Ask for the fee",
    citation: s.citation,
  }));
  return {
    jurisdictionId: r.jurisdictionId,
    jurisdictionName: r.jurisdictionName,
    rulesetVersion: r.rulesetVersion,
    ordinance: r.ordinance.code,
    effectiveDate: r.ordinance.effectiveDate,
    lastReviewed: r.ordinance.lastReviewed,
    rulesetUrl: `/data/rulesets/${r.jurisdictionId}.json`,
    generatedAt: report.generatedAt,
    verdict: report.verdict,
    summary: report.plainEnglishSummary,
    confidence: { score: report.confidenceScore, reason: report.confidenceReason },
    timeline: report.estimatedTimeline,
    inputs: [
      { label: "Jurisdiction", value: r.jurisdictionName },
      { label: "Zone", value: i.zone },
      { label: "Unit placement", value: r.structureTypes[i.aduType] ?? i.aduType },
      { label: "House form", value: HOUSE_FORM_LABELS[i.houseForm] },
      { label: "Unit floor area", value: sqft(i.aduSqFt) },
      { label: r.floorAreaRules.houseAreaLabel ?? "House floor area", value: sqft(i.houseSqFt) },
      ...(i.houseFootprintSqFt > 0 ? [{ label: "House footprint", value: sqft(i.houseFootprintSqFt) }] : []),
      ...(i.bedrooms > 0 ? [{ label: "Bedrooms in the unit", value: String(i.bedrooms) }] : []),
      ...(i.wholeBasement ? [{ label: "Only the basement", value: "Yes" }] : []),
      { label: "Lot", value: `${sqft(i.lotSqFt)}${i.lotWidthFt ? `, ${i.lotWidthFt} ft wide` : ""}` },
      ...(detached
        ? [
            { label: "Separate building", value: `${i.accessoryStories} ${i.accessoryStories === 1 ? "story" : "stories"}${i.accessoryHeightFt ? `, ${i.accessoryHeightFt} ft` : ""}` },
            ...(i.otherAccessorySqFt > 0 ? [{ label: "Other sheds and garages", value: sqft(i.otherAccessorySqFt) }] : []),
            ...(r.accessoryBuilding?.permanentAccess ? [{ label: "Permanent access", value: accessOption?.label ?? "None of the listed routes" }] : []),
          ]
        : []),
      { label: "Owner-occupied", value: yes(i.ownerOccupied) },
      { label: "Will be rented", value: yes(i.willRent) },
    ],
    rows: report.rows.map((x) => ({ ruleId: x.ruleId, rule: x.rule, calculated: x.calculated, limit: x.limit, status: x.status, citation: x.citation })),
    sequence,
    precedents: toAuditPrecedents(matchPrecedents(report.rows, i.zone, r.jurisdictionId)),
    unverified: r.verification.unverified.map((u) => `${u.path}: ${u.reason}`),
    disclaimer: r.disclaimer,
  };
}

// ----------------------------------------------------------------------------- state laws

export function buildStateAudit(report: StateReport): AuditData {
  const i = report.inputs;
  return {
    jurisdictionId: report.stateId,
    jurisdictionName: `${report.stateName}: statewide ADU law`,
    rulesetVersion: report.dataVersion,
    ordinance: report.code,
    effectiveDate: report.inForce,
    lastReviewed: report.lastReviewed,
    rulesetUrl: `/data/states/${report.stateId}.json`,
    generatedAt: report.generatedAt,
    verdict: report.verdict,
    summary: report.plainEnglishSummary,
    confidence: null,
    timeline: report.estimatedTimeline,
    inputs: [
      { label: "State", value: report.stateName },
      { label: "Location", value: report.placeLabel },
      { label: "Unit", value: STATE_UNIT_LABELS[i.kind] },
      { label: "Unit size", value: sqft(i.aduSqFt) },
      ...(i.houseSqFt > 0 ? [{ label: "House size", value: sqft(i.houseSqFt) }] : []),
      ...(i.lotSqFt > 0 ? [{ label: "Lot", value: sqft(i.lotSqFt) }] : []),
      ...(i.heightFt > 0 ? [{ label: "Height", value: `${i.heightFt} ft` }] : []),
      ...(i.setbackFt !== null ? [{ label: "Nearest side or rear line", value: `${i.setbackFt} ft` }] : []),
      { label: "Owner lives there", value: yes(i.ownerHome) },
    ],
    rows: report.rows.map((x) => ({ ruleId: x.ruleId, rule: x.rule, calculated: x.calculated || "—", limit: x.limit, status: x.status, citation: x.citation })),
    sequence: report.actionChecklist.map((s) => ({ order: s.stepNumber, agency: s.agency, action: s.action, wait: "", fee: s.estimatedFee, citation: "" })),
    precedents: [],
    unverified: report.unverified.map((u) => u.reason),
    disclaimer: report.disclaimer,
  };
}
