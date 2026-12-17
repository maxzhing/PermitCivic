import type { Condition, ConfidenceModel, Permission, Ruleset, SequenceStep, StructureType, ZoneRule } from "@/types/ruleset";
import { SCREEN_LIMITS } from "../limits";
import { estimateCoverage, formatCoveragePct, COVERAGE_EXCEEDS_LOT } from "../coverage";
import { rulesetFor, type JurisdictionId } from "../rulesets";
import type { AnalysisReport, ChecklistStep, DeterministicFlag, FeeLine, HiddenTrap, RuleStatus, SoftCostSummary, Verdict } from "../types";

/**
 * Generic rule engine: evaluates a project against any ruleset written to the unified schema
 * (src/types/ruleset.ts). Montgomery County keeps its benchmark engine (deterministicEngine.ts),
 * which models county-specific rules the schema does not; every other jurisdiction runs here.
 *
 * Pure and synchronous: the same inputs and ruleset always give the same report.
 */

export type HouseForm = "DETACHED" | "SEMI_DETACHED" | "ROW";
export const HOUSE_FORM_LABELS: Record<HouseForm, string> = {
  DETACHED: "Detached house",
  SEMI_DETACHED: "Semi-detached house",
  ROW: "Row house",
};

export interface GenericInputs {
  jurisdictionId: JurisdictionId;
  zone: string;
  aduType: StructureType;
  /** Gross floor area of the unit. */
  aduSqFt: number;
  /** Gross floor area of the house. For a unit inside the house, the whole house including the unit. */
  houseSqFt: number;
  lotSqFt: number;
  lotWidthFt: number;
  houseForm: HouseForm;
  /** Accessory building stories (DETACHED only). */
  accessoryStories: number;
  /** Accessory building height in feet (DETACHED only). */
  accessoryHeightFt: number;
  /** Permanent access option id from the ruleset, or "NONE". */
  access: string;
  ownerOccupied: boolean;
  /** The accessory building already stands and predates the ruleset's by-right cutoff date. */
  accessoryBuildingExisting: boolean;
  willRent: boolean;
}

export interface RuleRow {
  ruleId: string;
  rule: string;
  calculated: string;
  limit: string;
  status: RuleStatus;
  /** A BLOCKER that zoning relief (special exception or variance) can cure. */
  curable: boolean;
  citation: string;
  note?: string;
}

/**
 * The generic engine's report: everything the Montgomery County engine reports (AnalysisReport:
 * verdict, confidence, summary, timeline, flags, traps, checklist, questions, soft costs), plus
 * the rule rows with calculated values and limits that the audit sheet prints.
 */
export interface GenericReport extends AnalysisReport {
  jurisdictionId: JurisdictionId;
  jurisdictionName: string;
  rulesetVersion: string;
  ordinanceCode: string;
  effectiveDate: string;
  lastReviewed: string;
  rows: RuleRow[];
  /** The filing steps that apply to this project, in order. */
  sequence: SequenceStep[];
  needsRelief: boolean;
  inputs: GenericInputs;
  structureLabel: string;
  coverage: { footprintSqFt: number; coveragePct: number; maxCoveragePct: number; accessoryFootprintSqFt: number };
  unverified: { path: string; reason: string }[];
  disclaimer: string;
  generatedAt: string;
}

/** Lower-case the first letter only, so zone names and acronyms keep their case. */
const lc = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const sqft = (n: number) => `${Math.round(n).toLocaleString("en-US")} sq ft`;
const pctText = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("en-US")}%`;
const PERMISSION_TEXT: Record<Permission, string> = {
  BY_RIGHT: "By right",
  SPECIAL_EXCEPTION: "Special exception",
  NOT_PERMITTED: "Not permitted",
};
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Used when a ruleset carries no confidenceModel. The same weights are written out in dc-washington.json. */
export const DEFAULT_CONFIDENCE_MODEL: ConfidenceModel = {
  base: 60,
  min: 50,
  max: 97,
  adjustments: [
    { id: "SITE_GEOMETRY", points: 9, reason: "lot and house size provided" },
    { id: "ADU_SIZE", points: 6, reason: "unit size provided" },
    { id: "LOT_WIDTH", points: 4, reason: "lot width provided for footprint and yard checks" },
    { id: "PRIMARY_SOURCE", points: 8, reason: "rules read in the primary code text" },
    { id: "UNVERIFIED_STEPS", points: -4, reason: "some filing-step values are not verified" },
    { id: "BUILDING_CODE_NOT_COMPILED", points: -5, reason: "building code (sprinklers, fire separation) not compiled" },
  ],
  overrides: [{ id: "STATUTORY_BAR", score: 96, reason: "statutory bar verified in the code text" }],
};

/** Clamp and clean inputs so the engine never sees NaN, negatives or an unknown zone. */
export function normalizeGenericInputs(raw: Partial<GenericInputs> & { jurisdictionId: JurisdictionId }): GenericInputs {
  const r = rulesetFor(raw.jurisdictionId);
  const zones = Object.keys(r.zones);
  const types = Object.keys(r.structureTypes) as StructureType[];
  const num = (v: unknown, max = 10_000_000) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
  };
  const accessIds = r.accessoryBuilding?.permanentAccess?.options.map((o) => o.id) ?? [];
  return {
    jurisdictionId: raw.jurisdictionId,
    zone: raw.zone && zones.includes(raw.zone) ? raw.zone : zones[0]!,
    aduType: raw.aduType && types.includes(raw.aduType) ? raw.aduType : types[0]!,
    aduSqFt: num(raw.aduSqFt),
    houseSqFt: num(raw.houseSqFt),
    lotSqFt: num(raw.lotSqFt),
    lotWidthFt: num(raw.lotWidthFt, 10_000),
    houseForm: raw.houseForm && raw.houseForm in HOUSE_FORM_LABELS ? raw.houseForm : "DETACHED",
    accessoryStories: Math.max(1, Math.min(Math.round(num(raw.accessoryStories, 10)) || 1, 10)),
    accessoryHeightFt: num(raw.accessoryHeightFt, 500),
    access: raw.access && accessIds.includes(raw.access) ? raw.access : "NONE",
    ownerOccupied: raw.ownerOccupied !== false,
    accessoryBuildingExisting: raw.accessoryBuildingExisting === true,
    willRent: raw.willRent !== false,
  };
}

/** The lot coverage cap for this house form. */
export function coverageCapFor(zone: ZoneRule, form: HouseForm): number {
  return form === "ROW" && zone.rowHouseCoveragePct !== undefined ? zone.rowHouseCoveragePct : zone.maxLotCoveragePct;
}

/** Accessory-building footprint allowance: the larger of the fixed allowance and the rear-yard share. */
export function accessoryAllowance(r: Ruleset, zone: ZoneRule, lotWidthFt: number): number | null {
  const ab = r.accessoryBuilding;
  if (!ab) return null;
  const share = ab.maxFootprintPctOfRequiredRearYard !== null && lotWidthFt > 0 ? (ab.maxFootprintPctOfRequiredRearYard / 100) * zone.rearSetbackFt * lotWidthFt : 0;
  const fixed = ab.maxFootprintSqFt ?? 0;
  const allowance = Math.max(share, fixed);
  return allowance > 0 ? allowance : null;
}

export function runGenericEngine(rawInputs: Partial<GenericInputs> & { jurisdictionId: JurisdictionId }, now = new Date()): GenericReport {
  const input = normalizeGenericInputs(rawInputs);
  const r = rulesetFor(input.jurisdictionId);
  const zone = r.zones[input.zone]!;
  const rows: RuleRow[] = [];
  const questions: string[] = [];
  const detached = input.aduType !== "ATTACHED";
  const perm = zone.permission;
  const flat = perm?.secondUnitIsPrincipal === true;
  const unitWord = flat ? "second unit" : "accessory unit";
  const relief = r.reliefBody ?? "zoning board";

  // PERM-01: is the unit allowed in this zone and placement? -------------------------------
  let permission: Permission = perm ? (detached ? perm.accessoryBuilding : perm.inDwelling) : "BY_RIGHT";
  let permNote = perm?.note;
  if (detached && perm?.accessoryBuildingByRightIfBuiltBefore && permission !== "BY_RIGHT" && input.accessoryBuildingExisting) {
    permission = "BY_RIGHT";
    permNote = `By right because the accessory building existed before ${perm.accessoryBuildingByRightIfBuiltBefore} and is not being expanded. ${perm.note ?? ""}`.trim();
  }
  rows.push({
    ruleId: "PERM-01",
    rule: flat
      ? `Second unit ${detached ? "in an accessory building" : "inside the house"} (${input.zone}: second principal unit, not an accessory apartment)`
      : `Accessory unit ${detached ? "in an accessory building" : "inside the house"} in ${input.zone}`,
    calculated: PERMISSION_TEXT[permission],
    limit: "By right",
    status: permission === "BY_RIGHT" ? "PASS" : "BLOCKER",
    curable: permission === "SPECIAL_EXCEPTION",
    citation: perm?.citation ?? zone.citation,
    note: permNote,
  });

  // ACCESS-01: permanent access to an accessory-building unit ---------------------------------
  const access = r.accessoryBuilding?.permanentAccess;
  if (detached && access) {
    const chosen = access.options.find((o) => o.id === input.access);
    const ok = Boolean(chosen);
    rows.push({
      ruleId: "ACCESS-01",
      rule: "Permanent access from the accessory building to a street",
      calculated: chosen ? chosen.label : "None of the listed routes",
      limit: `One of ${access.options.length} routes`,
      status: ok ? "PASS" : access.otherwise === "BY_RIGHT" ? "PASS" : "BLOCKER",
      curable: !ok && access.otherwise === "SPECIAL_EXCEPTION",
      citation: access.citation,
      note: ok
        ? undefined
        : access.otherwise === "SPECIAL_EXCEPTION"
          ? "Without permanent access the unit needs a special exception."
          : access.otherwise === "NOT_PERMITTED"
            ? "Without permanent access the unit is not permitted."
            : undefined,
    });
  }

  // OWN-01: owner occupancy -------------------------------------------------------------------
  const lic = r.licensingAndSequence;
  if (lic.ownerOccupancyRequired && !flat) {
    const waivable = lic.ownerOccupancyWaivable !== false;
    rows.push({
      ruleId: "OWN-01",
      rule: "The owner lives in the house or the unit",
      calculated: input.ownerOccupied ? "Owner-occupied" : "Not owner-occupied",
      limit: "Owner-occupied for as long as the unit exists",
      status: input.ownerOccupied ? "PASS" : "BLOCKER",
      curable: !input.ownerOccupied && waivable,
      citation: lic.ownerOccupancyCitation,
      note: !input.ownerOccupied && !waivable ? `The ${relief} may not waive this requirement.` : undefined,
    });
  } else if (lic.ownerOccupancyRequired && flat) {
    rows.push({
      ruleId: "OWN-01",
      rule: "Owner occupancy",
      calculated: "Not required for a second principal unit",
      limit: "Applies to accessory apartments only",
      status: "PASS",
      curable: false,
      citation: perm?.citation ?? lic.ownerOccupancyCitation,
    });
  }

  // GFA-02: minimum house size before an inside unit ----------------------------------------------
  if (!detached && !flat && zone.minPrincipalGfaSqFt !== undefined) {
    const ok = input.houseSqFt >= zone.minPrincipalGfaSqFt;
    rows.push({
      ruleId: "GFA-02",
      rule: "Minimum gross floor area of the house (excluding garage)",
      calculated: input.houseSqFt > 0 ? sqft(input.houseSqFt) : "Not entered",
      limit: `≥ ${sqft(zone.minPrincipalGfaSqFt)}`,
      status: input.houseSqFt <= 0 ? "WARNING" : ok ? "PASS" : "BLOCKER",
      curable: !ok,
      citation: zone.minPrincipalGfaCitation ?? zone.citation,
    });
  }

  // FA-01: unit floor area ---------------------------------------------------------------------
  const fa = r.floorAreaRules;
  if (fa.appliesTo.includes(input.aduType) && !flat) {
    const basisArea = input.houseSqFt;
    const pctLimit = (fa.maxPctOfPrimary / 100) * basisArea;
    const limitSqFt = fa.hardCapSqFt !== null ? Math.min(pctLimit, fa.hardCapSqFt) : pctLimit;
    const share = basisArea > 0 ? (input.aduSqFt / basisArea) * 100 : Infinity;
    const status: RuleStatus = basisArea <= 0 || input.aduSqFt <= 0 ? "WARNING" : input.aduSqFt > limitSqFt ? "BLOCKER" : share > fa.maxPctOfPrimary - 2 ? "WARNING" : "PASS";
    rows.push({
      ruleId: "FA-01",
      rule: fa.basis === "WHOLE_HOUSE" ? "Unit share of the house's gross floor area" : "Unit floor area against the main house",
      calculated: basisArea > 0 && input.aduSqFt > 0 ? `${sqft(input.aduSqFt)} (${pctText(share)})` : "Not entered",
      limit: `≤ ${fa.maxPctOfPrimary}%${basisArea > 0 ? ` (${sqft(limitSqFt)})` : ""}${fa.hardCapSqFt !== null ? `, cap ${sqft(fa.hardCapSqFt)}` : ""}`,
      status,
      curable: status === "BLOCKER",
      citation: fa.citation,
      note:
        fa.basis === "WHOLE_HOUSE"
          ? "Measured against the whole house, apartment included. Enter the house area with the apartment in it."
          : undefined,
    });
  }

  // ACC-01 and HT-01: accessory building size and height -------------------------------------------
  const stories = detached ? input.accessoryStories : 1;
  const accessoryFootprint = detached ? input.aduSqFt / stories : 0;
  if (detached && r.accessoryBuilding) {
    const allowance = accessoryAllowance(r, zone, input.lotWidthFt);
    if (allowance !== null) {
      const ok = accessoryFootprint <= allowance;
      const ab = r.accessoryBuilding;
      rows.push({
        ruleId: "ACC-01",
        rule: "Accessory building footprint",
        calculated: input.aduSqFt > 0 ? `${sqft(accessoryFootprint)} (${sqft(input.aduSqFt)} over ${stories} ${stories === 1 ? "story" : "stories"})` : "Not entered",
        limit: `≤ ${sqft(allowance)}${
          ab.maxFootprintPctOfRequiredRearYard !== null && ab.maxFootprintSqFt !== null
            ? ` (greater of ${ab.maxFootprintPctOfRequiredRearYard}% of the ${zone.rearSetbackFt} ft rear yard${input.lotWidthFt > 0 ? ` × ${input.lotWidthFt} ft` : ""} or ${sqft(ab.maxFootprintSqFt)})`
            : ""
        }`,
        status: input.aduSqFt <= 0 ? "WARNING" : ok ? "PASS" : "BLOCKER",
        curable: !ok,
        citation: ab.citation,
      });
    }
    const maxStories = zone.maxStories ?? r.accessoryBuilding.maxStories;
    const tooTall = input.accessoryHeightFt > zone.maxHeightFt;
    const tooManyStories = maxStories !== null && maxStories !== undefined && stories > maxStories;
    rows.push({
      ruleId: "HT-01",
      rule: "Accessory building height and stories",
      calculated: `${input.accessoryHeightFt > 0 ? `${input.accessoryHeightFt} ft` : "height not entered"}, ${stories} ${stories === 1 ? "story" : "stories"}`,
      limit: `≤ ${zone.maxHeightFt} ft${maxStories ? `, ${maxStories} stories` : ""}`,
      status: tooTall || tooManyStories ? "BLOCKER" : input.accessoryHeightFt <= 0 ? "WARNING" : "PASS",
      curable: tooTall || tooManyStories,
      citation: zone.citation,
    });
  }

  // COV-01: lot coverage / lot occupancy ------------------------------------------------------------
  const cap = coverageCapFor(zone, input.houseForm);
  const cov = estimateCoverage({
    aduType: detached ? "DETACHED" : "ATTACHED",
    aduSqFt: accessoryFootprint,
    primarySqFt: input.houseSqFt,
    lotSqFt: input.lotSqFt,
    maxCoveragePct: cap,
    warningMarginPctPoints: 2,
  });
  const covKnown = input.lotSqFt > 0 && input.houseSqFt > 0;
  rows.push({
    ruleId: "COV-01",
    rule: `Lot occupancy (${HOUSE_FORM_LABELS[input.houseForm].toLowerCase()}${detached ? " + accessory building" : ""})`,
    calculated: covKnown ? `${formatCoveragePct(cov.coveragePct)} (${sqft(cov.footprintSqFt)} footprint)` : "Not entered",
    limit: `≤ ${cap}%`,
    status: !covKnown ? "WARNING" : cov.state === "EXCEEDS_LOT" || cov.state === "OVER_ZONE_CAP" ? "BLOCKER" : cov.state === "NEAR_LIMIT" ? "WARNING" : "PASS",
    curable: covKnown && cov.state === "OVER_ZONE_CAP",
    citation: zone.citation,
    note: covKnown
      ? cov.state === "EXCEEDS_LOT"
        ? `${COVERAGE_EXCEEDS_LOT}. Check the house and lot areas.`
        : "Estimate: house footprint taken as half its floor area (two stories)."
      : undefined,
  });

  // SB-01: room for the accessory building outside the required rear yard -------------------------------
  if (detached && input.lotSqFt > 0 && input.lotWidthFt > 0 && input.aduSqFt > 0 && cov.state !== "EXCEEDS_LOT") {
    const depth = input.lotSqFt / input.lotWidthFt;
    const houseDepth = cov.houseFootprintSqFt / input.lotWidthFt;
    const room = depth - houseDepth - zone.rearSetbackFt;
    const accDepth = Math.min(Math.sqrt(accessoryFootprint), accessoryFootprint / Math.max(input.lotWidthFt - 2 * zone.sideSetbackFt, 8));
    const fits = room >= accDepth;
    rows.push({
      ruleId: "SB-01",
      rule: "Accessory building sits between the house and the required rear yard",
      calculated: `${Math.max(0, Math.round(room))} ft of depth available`,
      limit: `≥ ${Math.ceil(accDepth)} ft, keeping the ${zone.rearSetbackFt} ft rear yard clear`,
      status: fits ? "PASS" : "WARNING",
      curable: true,
      citation: r.accessoryBuilding?.citation ?? zone.citation,
      note: `Estimate from a ${Math.round(depth)} ft deep lot. Confirm on a surveyed plat.`,
    });
  }

  // LOT-01: lot area ---------------------------------------------------------------------------------
  if (input.lotSqFt > 0) {
    const ok = input.lotSqFt >= zone.minLotSqFt;
    rows.push({
      ruleId: "LOT-01",
      rule: "Lot area",
      calculated: sqft(input.lotSqFt),
      limit: `≥ ${sqft(zone.minLotSqFt)}`,
      status: ok ? "PASS" : "WARNING",
      curable: true,
      citation: zone.citation,
      note: ok ? undefined : zone.note ?? "Below the zone minimum; ask whether the lot is a buildable lot of record.",
    });
  }

  // PARK-01 ------------------------------------------------------------------------------------------
  rows.push({
    ruleId: "PARK-01",
    rule: "Parking spaces added by the unit",
    calculated: `${r.parking.aduSpacesRequired} required`,
    limit:
      r.parking.transitExemptRadiusMiles === null
        ? `${r.parking.aduSpacesRequired} (no transit exemption in these zones)`
        : `${r.parking.aduSpacesRequired} outside ${r.parking.transitExemptRadiusMiles} mi of transit`,
    status: "PASS",
    curable: false,
    citation: r.parking.citation,
    note: r.parking.transitLabel,
  });

  // FIRE-01 ------------------------------------------------------------------------------------------
  if (r.fireSuppression && r.fireSuppression.triggerStructures.includes(input.aduType)) {
    const [lo, hi] = r.fireSuppression.estimatedCostRange;
    rows.push({
      ruleId: "FIRE-01",
      rule: "Residential sprinkler system",
      calculated: "Required for this structure type",
      limit: `Budget $${lo.toLocaleString("en-US")}–$${hi.toLocaleString("en-US")}`,
      status: "WARNING",
      curable: true,
      citation: r.fireSuppression.citation,
    });
  }

  // Verdict ---------------------------------------------------------------------------------------------
  const missing = input.aduSqFt <= 0 || input.lotSqFt <= 0 || input.houseSqFt <= 0;
  const blockers = rows.filter((x) => x.status === "BLOCKER");
  const hard = blockers.filter((x) => !x.curable);
  const reliefRows = blockers.filter((x) => x.curable);
  const needsRelief = reliefRows.length > 0;
  const verdict: Verdict = missing ? "INSUFFICIENT INFO" : hard.length ? "RESTRICTED" : needsRelief ? "CONDITIONAL / NEEDS VARIANCE" : "LIKELY ALLOWED";

  const sequence = lic.steps.filter((s) => s.when === "ALWAYS" || (s.when === "ZONING_RELIEF" && needsRelief) || (s.when === "RENTAL" && input.willRent));

  // Facts that traps and questions in the ruleset can depend on.
  const facts: Record<Condition, boolean> = {
    ALWAYS: true,
    ZONING_RELIEF: needsRelief,
    RENTAL: input.willRent,
    DETACHED: detached,
    ATTACHED: !detached,
    ROW_HOUSE: input.houseForm === "ROW",
    NOT_OWNER_OCCUPIED: !input.ownerOccupied,
    ACCESSORY_APARTMENT: !flat,
    SECOND_PRINCIPAL_UNIT: flat,
  };
  const applies = (when: Condition[]) => when.every((c) => facts[c]);

  let summary: string;
  if (missing) {
    summary = `Enter the unit area, the house area and the lot area to run every ${r.jurisdictionName} rule. Rules that need a missing number are marked as warnings.`;
  } else if (hard.length) {
    const ownBar = hard.some((h) => h.ruleId === "OWN-01");
    summary = `As described, this ${unitWord} cannot be approved in ${input.zone}: ${hard.map((h) => `${lc(h.rule)} (${lc(h.calculated)})`).join("; ")}.${
      ownBar ? ` The ${relief} cannot waive owner occupancy.` : ""
    }${
      hard.some((h) => h.ruleId === "PERM-01") && Object.values(r.zones).some((z) => z.permission?.secondUnitIsPrincipal)
        ? " Where the code allows a second principal unit instead, that is the route."
        : ""
    }`;
  } else if (needsRelief) {
    const n = reliefRows.length;
    summary = `The ${unitWord} needs zoning relief from the ${relief} for ${n} item${n === 1 ? "" : "s"}: ${reliefRows.map((x) => lc(x.rule)).join("; ")}. Otherwise the project meets the compiled rules.`;
  } else {
    summary = `The ${unitWord} meets every compiled ${r.jurisdictionName} rule as entered and can go to ${sequence[0]?.agency ?? "permitting"} by right. ${
      rows.some((x) => x.status === "WARNING") ? "Check the warnings before filing." : ""
    }`.trim();
  }

  // Questions ----------------------------------------------------------------------------------------------
  for (const q of r.questions ?? []) if (applies(q.when)) questions.push(q.text);
  if (!r.fireSuppression) {
    questions.push("Does the building code require a sprinkler system or a fire separation between the units? This ruleset does not compile building code requirements.");
  }
  questions.push(`Is the property in a historic district or an overlay this ruleset does not model? Ask the zoning administrator before design.`);

  // Traps ------------------------------------------------------------------------------------------------------
  const hiddenTraps: HiddenTrap[] = (r.traps ?? [])
    .filter((t) => applies(t.when))
    .map((t) => ({ title: t.title, explanation: t.explanation, ruleCitation: t.citation, estimatedCostImpact: t.costImpact }));

  // Checklist, in filing order --------------------------------------------------------------------------------------
  const waitText = (st: SequenceStep) =>
    st.waitDays === undefined ? null : st.waitDaysMax !== undefined ? `${st.waitDays}–${st.waitDaysMax} days` : `${st.waitDays} days`;
  const actionChecklist: ChecklistStep[] = sequence.map((st, i) => ({
    stepNumber: i + 1,
    action: st.action,
    agency: st.agencyShort ?? st.agency,
    requiredFormOrDoc: st.document ?? `The agency's current submission checklist (${st.agency})`,
    estimatedFee: st.feeUsd !== undefined ? usd(st.feeUsd) : "Not set in the code",
    proTip: [st.note, waitText(st) ? `Allow ${waitText(st)}.` : null, `Rule: ${st.citation}.`].filter(Boolean).join(" "),
  }));

  // Timeline ------------------------------------------------------------------------------------------------------------
  const timed = sequence.filter((st) => st.waitDays !== undefined);
  const untimed = sequence.filter((st) => st.waitDays === undefined);
  const lo = timed.reduce((n, st) => n + (st.waitDays ?? 0), 0);
  const hi = timed.reduce((n, st) => n + (st.waitDaysMax ?? st.waitDays ?? 0), 0);
  const weeks = (d: number) => Math.max(1, Math.round(d / 7));
  const order = sequence.map((st) => st.agencyShort ?? st.agency).join(" → ");
  const estimatedTimeline = !sequence.length
    ? "No filing steps are compiled for this project."
    : timed.length
      ? `${sequence.length} step${sequence.length === 1 ? "" : "s"} in order (${order}). Fixed waits add up to about ${weeks(lo)}${hi > lo ? `–${weeks(hi)}` : ""} weeks${
          untimed.length ? `, plus review time at ${untimed.map((st) => st.agencyShort ?? st.agency).join(", ")}, which the code does not set` : ""
        }.`
      : `${sequence.length} step${sequence.length === 1 ? "" : "s"} in order (${order}). The code sets no review time${sequence.length === 1 ? "" : "s"} for ${sequence.length === 1 ? "it; ask the agency" : "them; ask each agency"} for its current processing time before you plan construction.${
          needsRelief ? ` A ${relief} case adds a public hearing before the building permit.` : ""
        }`;

  // Soft costs --------------------------------------------------------------------------------------------------------------
  const lines: FeeLine[] = sequence.map((st) => ({
    agency: st.agencyShort ?? st.agency,
    label: st.action,
    usd: st.feeUsd ?? null,
    approximate: false,
    waived: false,
    unknownText: `${st.agencyShort ?? st.agency} fee not in the code`,
  }));
  const known = lines.filter((l) => l.usd !== null);
  const unpriced = [...new Set(lines.filter((l) => l.usd === null).map((l) => l.agency))];
  const fire = r.fireSuppression;
  const sprinklered = fire?.triggerStructures.includes(input.aduType) ?? false;
  const fireUnverified = r.verification.unverified.find((u) => u.path === "fireSuppression");
  const design = r.softCosts;
  const caughtRuleIds = design ? [...new Set(rows.filter((x) => x.status !== "PASS" && design.designRuleIds.includes(x.ruleId)).map((x) => x.ruleId))] : [];
  const softCostSummary: SoftCostSummary = {
    filingFees: {
      title: "Known filing fees (partial)",
      unsetValue: "Not in the code",
      lines,
      totalUsd: known.length ? known.reduce((n, l) => n + (l.usd ?? 0), 0) : null,
      approximate: false,
      note: lines.length > known.length
        ? `Only fees the code itself sets are counted; ${unpriced.join(", ")} set${unpriced.length === 1 ? "s" : ""} the rest.`
        : "Every filing fee for these steps is set in the code.",
    },
    hardware: fire
      ? sprinklered
        ? { lowUsd: fire.estimatedCostRange[0], highUsd: fire.estimatedCostRange[1], label: "Residential sprinklers", note: `Required for this structure type (${fire.citation}).` }
        : { lowUsd: 0, highUsd: 0, label: "No sprinkler mandate", note: `The compiled sprinkler rule does not cover this structure type (${fire.citation}).` }
      : {
          lowUsd: null,
          highUsd: null,
          unsetValue: "Not compiled",
          label: "Sprinklers and fire separation come from the building code",
          note: fireUnverified?.reason ?? "This ruleset does not compile building code requirements.",
        },
    savings: design
      ? {
          lowUsd: design.designRevisionAvoidedUsd.low,
          highUsd: design.designRevisionAvoidedUsd.high,
          caughtRuleIds,
          note: caughtRuleIds.length ? `Flagged before design: ${caughtRuleIds.join(", ")}. ${design.note}` : design.note,
        }
      : null,
  };

  // Confidence -----------------------------------------------------------------------------------------------------------------
  const model = r.confidenceModel ?? DEFAULT_CONFIDENCE_MODEL;
  const sequencePaths = sequence.map((st) => `licensingAndSequence.steps.${lic.steps.indexOf(st)}`);
  const stepUnverified = r.verification.unverified.some(
    (u) => u.path === "licensingAndSequence.steps" || sequencePaths.some((p) => u.path === p || u.path.startsWith(`${p}.`)),
  );
  const when: Record<ConfidenceModel["adjustments"][number]["id"], boolean> = {
    SITE_GEOMETRY: covKnown && cov.state !== "EXCEEDS_LOT",
    ADU_SIZE: input.aduSqFt > 0,
    LOT_WIDTH: detached && input.lotWidthFt > 0,
    PRIMARY_SOURCE: r.verification.status === "VERIFIED_PRIMARY",
    UNVERIFIED_STEPS: stepUnverified,
    BUILDING_CODE_NOT_COMPILED: !fire,
  };
  const used = model.adjustments.filter((a) => when[a.id]);
  const raw = used.reduce((n, a) => n + a.points, model.base);
  const clamped = Math.min(model.max, Math.max(model.min, raw));
  const bar = model.overrides.find((o) => o.id === "STATUTORY_BAR");
  let confidenceScore = clamped;
  let confidenceReason = `Base ${model.base}${used.length ? `: ${used.map((a) => `${a.reason} (${a.points > 0 ? "+" : ""}${a.points})`).join(", ")}` : ""}${
    clamped !== raw ? `; clamped to ${clamped}` : ""
  }.`;
  if (bar && !missing && hard.length) {
    confidenceScore = bar.score;
    confidenceReason = `${bar.reason}: ${hard.map((h) => h.citation).join("; ")}.`;
  }

  const deterministicFlags: DeterministicFlag[] = rows.map((x) => ({
    ruleId: x.ruleId,
    status: x.status,
    label: `${x.rule}: ${x.calculated}; limit ${x.limit}.${x.status === "BLOCKER" ? (x.curable ? ` Needs ${relief} relief.` : " Cannot be waived.") : ""}${
      x.note && x.status !== "PASS" ? ` ${x.note}` : ""
    }`,
    citation: x.citation,
  }));

  return {
    jurisdictionId: input.jurisdictionId,
    jurisdictionName: r.jurisdictionName,
    rulesetVersion: r.rulesetVersion,
    ordinanceCode: r.ordinance.code,
    effectiveDate: r.ordinance.effectiveDate,
    lastReviewed: r.ordinance.lastReviewed,
    verdict,
    confidenceScore,
    confidenceReason,
    plainEnglishSummary: summary,
    estimatedTimeline,
    deterministicFlags,
    hiddenTraps,
    actionChecklist,
    questionsToAskInspector: questions,
    softCostSummary,
    projectBudget: null,
    limits: [...SCREEN_LIMITS],
    rows,
    sequence,
    needsRelief,
    inputs: input,
    structureLabel: r.structureTypes[input.aduType] ?? input.aduType,
    coverage: { footprintSqFt: cov.footprintSqFt, coveragePct: cov.coveragePct, maxCoveragePct: cap, accessoryFootprintSqFt: accessoryFootprint },
    unverified: r.verification.unverified,
    disclaimer: r.disclaimer,
    generatedAt: now.toISOString(),
  };
}
