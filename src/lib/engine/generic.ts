import type { Condition, ConfidenceModel, Permission, SequenceStep, StructureType } from "@/types/ruleset";
import { SCREEN_LIMITS } from "../limits";
import { estimateCoverage, formatCoveragePct, COVERAGE_EXCEEDS_LOT } from "../coverage";
import { rulesetFor, type JurisdictionId } from "../rulesets";
import { accessOptionsFor, accessoryAllowance, accessorySetbacks, coverageCapFor, floorAreaLimit, HOUSE_FORM_LABELS, type GenericInputs } from "./local";
import type { AnalysisReport, ChecklistStep, DeterministicFlag, FeeLine, HiddenTrap, RuleStatus, SoftCostSummary, Verdict } from "../types";

/**
 * Generic rule engine: evaluates a project against any ruleset written to the unified schema
 * (src/types/ruleset.ts). Montgomery County keeps its benchmark engine (deterministicEngine.ts),
 * which models county-specific rules the schema does not; every other local ruleset runs here.
 * Statewide laws run on their own engine (stateLaw.ts).
 *
 * Pure and synchronous: the same inputs and ruleset always give the same report.
 */

export type { GenericInputs, HouseForm } from "./local";
export { HOUSE_FORM_LABELS } from "./local";

export interface RuleRow {
  ruleId: string;
  rule: string;
  calculated: string;
  limit: string;
  status: RuleStatus;
  /** A BLOCKER that zoning relief (special exception or variance) can cure. */
  curable: boolean;
  citation: string;
  sourceUrl?: string;
  note?: string;
  /** The change that would make it pass. */
  fix?: string;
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
  coverage: { footprintSqFt: number; coveragePct: number; maxCoveragePct: number | null; accessoryFootprintSqFt: number };
  unverified: { path: string; reason: string }[];
  disclaimer: string;
  generatedAt: string;
}

/** Lower-case the first letter only, so zone names and acronyms keep their case. */
const lc = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-US");
const sqft = (n: number) => `${Math.round(n).toLocaleString("en-US")} sq ft`;
const floorSqft = (n: number) => `${Math.floor(n + 1e-6).toLocaleString("en-US")} sq ft`;
const pctText = (n: number) => `${num(n)}%`;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const storyText = (n: number) => (n === 1 ? "1 story" : n === 1.5 ? "1½ stories" : `${n} stories`);
const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`);
const PERMISSION_TEXT: Record<Permission, string> = {
  BY_RIGHT: "Allowed by right",
  SPECIAL_EXCEPTION: "Needs board approval",
  NOT_PERMITTED: "Not allowed",
};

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
  const n = (v: unknown, max = 10_000_000) => {
    const x = typeof v === "number" ? v : Number(v);
    return Number.isFinite(x) && x > 0 ? Math.min(x, max) : 0;
  };
  const zone = raw.zone && zones.includes(raw.zone) ? raw.zone : zones[0]!;
  const accessIds = accessOptionsFor(r, r.zones[zone]!).map((o) => o.id);
  const stories = n(raw.accessoryStories, 10) || 1;
  return {
    jurisdictionId: raw.jurisdictionId,
    zone,
    aduType: raw.aduType && types.includes(raw.aduType) ? raw.aduType : types[0]!,
    aduSqFt: n(raw.aduSqFt),
    houseSqFt: n(raw.houseSqFt),
    houseFootprintSqFt: n(raw.houseFootprintSqFt),
    lotSqFt: n(raw.lotSqFt),
    lotWidthFt: n(raw.lotWidthFt, 10_000),
    houseForm: raw.houseForm && raw.houseForm in HOUSE_FORM_LABELS ? raw.houseForm : "DETACHED",
    // Whole stories, or a story and a half.
    accessoryStories: stories === 1.5 ? 1.5 : Math.max(1, Math.round(stories)),
    accessoryHeightFt: n(raw.accessoryHeightFt, 500),
    otherAccessorySqFt: n(raw.otherAccessorySqFt),
    bedrooms: Math.min(Math.round(n(raw.bedrooms, 20)), 20),
    wholeBasement: raw.wholeBasement === true,
    access: raw.access && accessIds.includes(raw.access) ? raw.access : "NONE",
    ownerOccupied: raw.ownerOccupied !== false,
    accessoryBuildingExisting: raw.accessoryBuildingExisting === true,
    willRent: raw.willRent !== false,
  };
}

export function runGenericEngine(rawInputs: Partial<GenericInputs> & { jurisdictionId: JurisdictionId }, now = new Date()): GenericReport {
  const input = normalizeGenericInputs(rawInputs);
  const r = rulesetFor(input.jurisdictionId);
  const zone = r.zones[input.zone]!;
  const rows: RuleRow[] = [];
  const detached = input.aduType !== "ATTACHED";
  const perm = zone.permission;
  const flat = perm?.secondUnitIsPrincipal === true;
  const unitWord = flat ? "second unit" : "unit";
  const relief = r.reliefBody ?? "zoning board";
  const ab = r.accessoryBuilding;
  const houseFootprint = input.houseFootprintSqFt > 0 ? input.houseFootprintSqFt : input.houseSqFt / 2;
  const footprintNote = input.houseFootprintSqFt > 0 ? undefined : "House footprint estimated as half its floor area. Enter the real one if you know it.";
  const stories = detached ? input.accessoryStories : 1;
  const accessoryFootprint = detached ? input.aduSqFt / stories : 0;
  const defaultSource = r.sources?.[0]?.url ?? r.ordinance.sourceUrls[0];
  const buildingSource = ab?.sourceUrl ?? defaultSource;
  const push = (row: RuleRow) => rows.push({ sourceUrl: defaultSource, ...row });

  // HOUSE-01: is this kind of house eligible? -----------------------------------------------
  if (r.houseForms) {
    const allowed = detached ? r.houseForms.accessoryBuilding : r.houseForms.inDwelling;
    const ok = allowed.includes(input.houseForm);
    push({
      ruleId: "HOUSE-01",
      rule: detached ? "House type for a unit in a separate building" : "House type for a unit in the house",
      calculated: HOUSE_FORM_LABELS[input.houseForm],
      limit: allowed.length ? list(allowed.map((f) => HOUSE_FORM_LABELS[f])) : "None",
      status: ok ? "PASS" : "BLOCKER",
      curable: false,
      citation: r.houseForms.citation,
      sourceUrl: r.houseForms.sourceUrl ?? defaultSource,
      note: r.houseForms.note,
      fix: !ok && detached && r.houseForms.inDwelling.includes(input.houseForm) ? "Put the unit inside or against the house instead." : undefined,
    });
  }

  // PERM-01: is the unit allowed in this zone and placement? -------------------------------
  let permission: Permission = perm ? (detached ? perm.accessoryBuilding : perm.inDwelling) : "BY_RIGHT";
  let permNote = perm?.note;
  if (detached && perm?.accessoryBuildingByRightIfBuiltBefore && permission !== "BY_RIGHT" && input.accessoryBuildingExisting) {
    permission = "BY_RIGHT";
    permNote = `By right because the building existed before ${perm.accessoryBuildingByRightIfBuiltBefore} and is not being expanded. ${perm.note ?? ""}`.trim();
  }
  push({
    ruleId: "PERM-01",
    rule: flat ? `Second home ${detached ? "in a separate building" : "in the house"} in ${input.zone}` : `Unit ${detached ? "in a separate building" : "in the house"} in ${input.zone}`,
    calculated: PERMISSION_TEXT[permission],
    limit: "Allowed by right",
    status: permission === "BY_RIGHT" ? "PASS" : "BLOCKER",
    curable: permission === "SPECIAL_EXCEPTION",
    citation: perm?.citation ?? zone.citation,
    note: permNote,
  });

  // LOT-02: smallest lot for a unit in a separate building --------------------------------------
  if (detached && zone.minLotForAccessoryUnitSqFt !== undefined) {
    const min = zone.minLotForAccessoryUnitSqFt;
    const ok = input.lotSqFt >= min;
    push({
      ruleId: "LOT-02",
      rule: "Lot size for a unit in a separate building",
      calculated: input.lotSqFt > 0 ? sqft(input.lotSqFt) : "Not entered",
      limit: `≥ ${sqft(min)}`,
      status: input.lotSqFt <= 0 ? "WARNING" : ok ? "PASS" : "BLOCKER",
      curable: !ok,
      citation: zone.minLotForAccessoryUnitCitation ?? zone.citation,
      fix: input.lotSqFt > 0 && !ok ? `Put the unit inside or against the house, or ask the ${relief}.` : undefined,
    });
  }

  // ACCESS-01: permanent access to a unit in a separate building ---------------------------------
  const access = ab?.permanentAccess;
  const accessOptions = accessOptionsFor(r, zone);
  if (detached && access && accessOptions.length) {
    const chosen = accessOptions.find((o) => o.id === input.access);
    const ok = Boolean(chosen);
    push({
      ruleId: "ACCESS-01",
      rule: "A permanent way from the unit to a street",
      calculated: chosen ? chosen.label : "None of the listed routes",
      limit: `One of ${accessOptions.length} routes`,
      status: ok || access.otherwise === "BY_RIGHT" ? "PASS" : "BLOCKER",
      curable: !ok && access.otherwise === "SPECIAL_EXCEPTION",
      citation: access.citation,
      note: ok ? undefined : access.otherwise === "NOT_PERMITTED" ? "Without one, the unit is not allowed." : undefined,
    });
  }

  // OWN-01: owner occupancy -------------------------------------------------------------------
  const lic = r.licensingAndSequence;
  if (lic.ownerOccupancyRequired && !flat) {
    const waivable = lic.ownerOccupancyWaivable !== false;
    const atApproval = lic.ownerOccupancyTiming === "AT_APPROVAL";
    push({
      ruleId: "OWN-01",
      rule: "The owner lives in the house or the unit",
      calculated: input.ownerOccupied ? "Owner lives there" : "Owner does not live there",
      limit: atApproval ? "When the unit is approved" : "For as long as the unit exists",
      status: input.ownerOccupied ? "PASS" : "BLOCKER",
      curable: !input.ownerOccupied && waivable,
      citation: lic.ownerOccupancyCitation,
      sourceUrl: lic.ownerOccupancySourceUrl ?? defaultSource,
      note: !input.ownerOccupied && !waivable ? `The ${relief} may not waive this.` : undefined,
      fix: input.ownerOccupied ? undefined : atApproval ? "Live in one of the units when it is approved." : "Live in one of the two units.",
    });
  } else {
    push({
      ruleId: "OWN-01",
      rule: "Owner living on the lot",
      calculated: "Not required",
      limit: flat ? "Applies to accessory apartments only" : "No rule",
      status: "PASS",
      curable: false,
      citation: flat ? (perm?.citation ?? lic.ownerOccupancyCitation) : lic.ownerOccupancyCitation,
      sourceUrl: lic.ownerOccupancySourceUrl ?? defaultSource,
    });
  }

  // GFA-02: minimum house size before an inside unit ----------------------------------------------
  if (!detached && !flat && zone.minPrincipalGfaSqFt !== undefined) {
    const ok = input.houseSqFt >= zone.minPrincipalGfaSqFt;
    push({
      ruleId: "GFA-02",
      rule: "House size needed before adding a unit inside (without the garage)",
      calculated: input.houseSqFt > 0 ? sqft(input.houseSqFt) : "Not entered",
      limit: `≥ ${sqft(zone.minPrincipalGfaSqFt)}`,
      status: input.houseSqFt <= 0 ? "WARNING" : ok ? "PASS" : "BLOCKER",
      curable: !ok,
      citation: zone.minPrincipalGfaCitation ?? zone.citation,
    });
  }

  // FA-01: unit floor area ---------------------------------------------------------------------
  const fa = r.floorAreaRules;
  const faSource = fa.sourceUrl ?? defaultSource;
  if (fa.appliesTo.includes(input.aduType) && !flat) {
    const { pct, cap, limit, small } = floorAreaLimit(r, input, houseFootprint);
    const basisText: Record<typeof fa.basis, string> = {
      PRIMARY_DWELLING: "of the house",
      WHOLE_HOUSE: "of the whole house",
      COMBINED: "of house + unit",
      HOUSE_FOOTPRINT: "of the house footprint",
    };
    const known = input.aduSqFt > 0 && input.houseSqFt > 0;
    const wholeBasement = !detached && input.wholeBasement && fa.wholeBasementAllowed === true;
    const over = known && limit !== null && input.aduSqFt > limit + 0.5;
    // Measured by footprint, a two-story unit can fit even when its floor area does not.
    const footprintFits = fa.basis === "HOUSE_FOOTPRINT" && over && detached && accessoryFootprint <= (limit ?? 0);
    const base = fa.basis === "COMBINED" ? input.houseSqFt + input.aduSqFt : fa.basis === "HOUSE_FOOTPRINT" ? houseFootprint : input.houseSqFt;
    const share = base > 0 ? (input.aduSqFt / base) * 100 : 0;
    const status: RuleStatus = !known ? "WARNING" : wholeBasement ? "PASS" : over ? (footprintFits ? "WARNING" : "BLOCKER") : limit !== null && input.aduSqFt > 0.97 * limit ? "WARNING" : "PASS";
    const limitText = [pct !== null ? `${pct}% ${basisText[fa.basis]}` : null, cap !== null ? sqft(cap) : null].filter(Boolean).join(" or ");
    push({
      ruleId: "FA-01",
      rule: "Unit size",
      calculated: known ? `${sqft(input.aduSqFt)}${pct !== null ? ` (${pctText(share)} ${basisText[fa.basis]})` : ""}` : "Not entered",
      limit: wholeBasement ? "The whole basement" : `≤ ${limitText}${pct !== null && cap !== null ? ", whichever is less" : ""}${known && limit !== null && pct !== null ? ` = ${floorSqft(limit)}` : ""}`,
      status,
      curable: status === "BLOCKER" && fa.overLimit !== "NOT_PERMITTED",
      citation: fa.citation,
      sourceUrl: faSource,
      note:
        [
          small ? `Limit for a house under ${sqft(fa.smallHouse!.underSqFt)}.` : null,
          footprintFits ? "The footprint fits, the floor area does not. Ask how the county measures a unit with an upper floor." : null,
          fa.note ?? null,
          fa.basis === "HOUSE_FOOTPRINT" ? (footprintNote ?? null) : null,
        ]
          .filter(Boolean)
          .join(" ") || undefined,
      fix: status === "BLOCKER" && limit !== null ? `Shrink the unit to ${floorSqft(limit)}.` : undefined,
    });
    if (fa.byRightMaxSqFt !== undefined && input.aduSqFt > 0) {
      const ok = input.aduSqFt <= fa.byRightMaxSqFt;
      push({
        ruleId: "FA-02",
        rule: "Unit size allowed without a hearing",
        calculated: sqft(input.aduSqFt),
        limit: `≤ ${sqft(fa.byRightMaxSqFt)}`,
        status: ok ? "PASS" : "BLOCKER",
        curable: !ok,
        citation: fa.byRightCitation ?? fa.citation,
        sourceUrl: faSource,
        fix: ok ? undefined : `Shrink the unit to ${floorSqft(fa.byRightMaxSqFt)}, or ask the ${relief}.`,
      });
    }
  }

  // BED-01: bedrooms ----------------------------------------------------------------------------
  if (r.occupancy?.maxBedrooms !== undefined && !flat) {
    const max = r.occupancy.maxBedrooms;
    const over = input.bedrooms > max;
    push({
      ruleId: "BED-01",
      rule: "Bedrooms in the unit",
      calculated: input.bedrooms > 0 ? String(input.bedrooms) : "Not entered",
      limit: `≤ ${max}`,
      status: over ? "BLOCKER" : input.bedrooms > 0 ? "PASS" : "WARNING",
      curable: over,
      citation: r.occupancy.citation,
      sourceUrl: r.occupancy.sourceUrl ?? defaultSource,
      fix: over ? `Plan ${max} bedroom${max === 1 ? "" : "s"} or fewer.` : undefined,
    });
  }

  // ACC-01..03 and HT-01: accessory building size and height -------------------------------------------
  const tier = ab?.combinedFootprintTiers?.find((t) => t.upToLotSqFt === null || input.lotSqFt <= t.upToLotSqFt);
  if (detached && ab) {
    const footprintText = input.aduSqFt > 0 ? `${sqft(accessoryFootprint)}${stories > 1 ? ` (${sqft(input.aduSqFt)} over ${storyText(stories)})` : ""}` : "Not entered";
    const allowance = accessoryAllowance(r, zone, input.lotWidthFt, houseFootprint);
    if (allowance !== null) {
      const ok = accessoryFootprint <= allowance + 0.5;
      const fixed = zone.accessoryFootprintSqFt ?? ab.maxFootprintSqFt;
      const options = [
        fixed !== null ? sqft(fixed) : null,
        ab.maxFootprintPctOfRequiredRearYard !== null ? `${ab.maxFootprintPctOfRequiredRearYard}% of the required rear yard` : null,
        ab.maxFootprintPctOfHouseFootprint !== undefined ? `${ab.maxFootprintPctOfHouseFootprint}% of the house footprint` : null,
      ].filter((x): x is string => x !== null);
      push({
        ruleId: "ACC-01",
        rule: "Footprint of the separate building",
        calculated: footprintText,
        limit: `≤ ${floorSqft(allowance)}${options.length > 1 ? ` (the larger of ${options.join(" and ")})` : ""}`,
        status: input.aduSqFt <= 0 ? "WARNING" : ok ? "PASS" : "BLOCKER",
        curable: !ok && fa.overLimit !== "NOT_PERMITTED",
        citation: ab.citation,
        sourceUrl: buildingSource,
        note: ab.maxFootprintPctOfHouseFootprint !== undefined ? footprintNote : undefined,
        fix: ok || input.aduSqFt <= 0 ? undefined : `Cut the footprint to ${floorSqft(allowance)}${stories < (zone.maxStories ?? ab.maxStories ?? 1) ? ", or add an upper floor" : ""}.`,
      });
    }
    if (ab.footprintCeilingPctOfHouse !== undefined) {
      const ceiling = (ab.footprintCeilingPctOfHouse / 100) * houseFootprint;
      const known = ceiling > 0 && input.aduSqFt > 0;
      const ok = accessoryFootprint <= ceiling + 0.5;
      push({
        ruleId: "ACC-02",
        rule: "Footprint against the house footprint",
        calculated: footprintText,
        limit: `≤ ${ab.footprintCeilingPctOfHouse}% of the house footprint${known ? ` = ${floorSqft(ceiling)}` : ""}`,
        status: !known ? "WARNING" : ok ? "PASS" : "BLOCKER",
        curable: known && !ok && fa.overLimit !== "NOT_PERMITTED",
        citation: ab.footprintCeilingCitation ?? ab.citation,
        sourceUrl: buildingSource,
        note: footprintNote,
        fix: known && !ok ? `Cut the footprint to ${floorSqft(ceiling)}.` : undefined,
      });
    }
    if (tier && input.lotSqFt > 0) {
      const total = accessoryFootprint + input.otherAccessorySqFt;
      const ok = total <= tier.maxSqFt + 0.5;
      push({
        ruleId: "ACC-03",
        rule: "All sheds, garages and the unit together",
        calculated: `${sqft(total)}${input.otherAccessorySqFt > 0 ? ` (${sqft(input.otherAccessorySqFt)} already there)` : ""}`,
        limit: `≤ ${sqft(tier.maxSqFt)} on a lot this size`,
        status: input.aduSqFt <= 0 ? "WARNING" : ok ? "PASS" : "BLOCKER",
        curable: !ok,
        citation: ab.combinedFootprintCitation ?? ab.citation,
        sourceUrl: buildingSource,
        fix: ok ? undefined : `Cut the footprint to ${floorSqft(Math.max(0, tier.maxSqFt - input.otherAccessorySqFt))}.`,
      });
    }
    const maxStories = zone.maxStories ?? ab.maxStories;
    if (zone.maxHeightFt !== null || maxStories !== null) {
      const tooTall = zone.maxHeightFt !== null && input.accessoryHeightFt > zone.maxHeightFt;
      const tooManyStories = maxStories !== null && stories > maxStories;
      push({
        ruleId: "HT-01",
        rule: "Height of the separate building",
        calculated: `${input.accessoryHeightFt > 0 ? `${num(input.accessoryHeightFt)} ft` : "Height not entered"}, ${storyText(stories)}`,
        limit: `≤ ${[zone.maxHeightFt !== null ? `${num(zone.maxHeightFt)} ft` : null, maxStories !== null ? storyText(maxStories) : null].filter(Boolean).join(" and ")}`,
        status: tooTall || tooManyStories ? "BLOCKER" : input.accessoryHeightFt <= 0 ? "WARNING" : "PASS",
        curable: tooTall || tooManyStories,
        citation: zone.citation,
        sourceUrl: buildingSource,
        note: ab.notTallerThanHouse ? "It may not be taller than the house either." : undefined,
        fix: tooTall ? `Lower it to ${num(zone.maxHeightFt!)} ft.` : tooManyStories ? `Keep it to ${storyText(maxStories!)}.` : undefined,
      });
    }
  }

  // COV-01: lot coverage / lot occupancy ------------------------------------------------------------
  const cap = coverageCapFor(zone, input.houseForm);
  const cov = estimateCoverage({
    aduType: detached && !zone.coverageExcludesUnit ? "DETACHED" : "ATTACHED",
    aduSqFt: accessoryFootprint + (detached ? input.otherAccessorySqFt : 0),
    primarySqFt: input.houseSqFt,
    houseFootprintSqFt: input.houseFootprintSqFt,
    lotSqFt: input.lotSqFt,
    maxCoveragePct: cap ?? 100,
    warningMarginPctPoints: cap === null ? 0 : 2,
  });
  const covKnown = input.lotSqFt > 0 && input.houseSqFt > 0;
  const overLot = covKnown && cov.state === "EXCEEDS_LOT";
  if (cap !== null || overLot) {
    push({
      ruleId: "COV-01",
      rule: zone.coverageExcludesUnit ? "Share of the lot the house covers (the unit does not count)" : `Share of the lot covered by the house${detached ? " and the unit" : ""}`,
      calculated: covKnown ? `${formatCoveragePct(cov.coveragePct)} (${sqft(cov.footprintSqFt)})` : "Not entered",
      limit: cap === null ? "≤ 100%" : `≤ ${cap}%`,
      status: !covKnown ? "WARNING" : overLot || (cov.state === "OVER_ZONE_CAP" && !zone.coverageExcludesUnit) ? "BLOCKER" : cov.state === "OK" ? "PASS" : "WARNING",
      curable: covKnown && cov.state === "OVER_ZONE_CAP",
      citation: zone.citation,
      note: overLot ? `${COVERAGE_EXCEEDS_LOT}. Check the house and lot sizes.` : covKnown ? footprintNote : undefined,
    });
  }

  // SB-01: setbacks, and whether the building fits behind the house ---------------------------------------
  if (detached) {
    const { sideFt, rearFt } = accessorySetbacks(zone, input.accessoryHeightFt, stories, input.houseForm);
    const share = ab?.maxRearYardCoveragePct;
    const yard = zone.requiredRearYardFt ?? 0;
    const shareSqFt = share !== undefined && yard > 0 && input.lotWidthFt > 0 ? (share / 100) * yard * input.lotWidthFt : null;
    const known = input.lotSqFt > 0 && input.lotWidthFt > 0 && input.aduSqFt > 0 && input.houseSqFt > 0 && cov.state !== "EXCEEDS_LOT";
    const limit = `≥ ${num(sideFt)} ft from the side lines, ${num(rearFt)} ft from the rear line${shareSqFt !== null ? `; ≤ ${floorSqft(shareSqFt)} of it in the rear ${num(yard)} ft` : ""}`;
    let calculated = "Enter the lot width to check the fit";
    let fits = true;
    if (known) {
      const depth = input.lotSqFt / input.lotWidthFt;
      const buildable = Math.max(input.lotWidthFt - 2 * sideFt, 8);
      const width = Math.min(Math.sqrt(accessoryFootprint), buildable);
      const unitDepth = accessoryFootprint / width;
      const houseDepth = houseFootprint / Math.max(input.houseForm === "ROW" ? input.lotWidthFt : input.lotWidthFt * 0.75, 12);
      const available = depth - (r.drawing?.frontYardFt ?? 20) - houseDepth;
      const gap = ab?.minDistanceFromHouseFt ?? 0;
      // The part of the building that may stand inside the required rear yard, where the code caps it.
      let needed = rearFt + unitDepth;
      if (shareSqFt !== null) {
        const inYard = Math.min(unitDepth, Math.max(yard - rearFt, 0), Math.max(shareSqFt - input.otherAccessorySqFt, 0) / width);
        if (inYard < unitDepth) needed = yard + (unitDepth - inYard);
      }
      needed += gap;
      fits = available >= needed;
      calculated = `Needs about ${Math.ceil(needed)} ft behind the house; about ${Math.max(0, Math.floor(available))} ft there`;
    }
    push({
      ruleId: "SB-01",
      rule: "Setbacks and room behind the house",
      calculated,
      limit,
      status: known && fits ? "PASS" : "WARNING",
      curable: true,
      citation: ab?.citation ?? zone.citation,
      sourceUrl: buildingSource,
      note: known ? "Estimated from lot size and width. Confirm on a surveyed plat." : undefined,
      fix: known && !fits ? "Make the building smaller or shallower, or check the real yard depth on your plat." : undefined,
    });
  }

  // LOT-01: lot area ---------------------------------------------------------------------------------
  if (input.lotSqFt > 0 && zone.minLotSqFt !== null && zone.minLotSqFt > 0) {
    const ok = input.lotSqFt >= zone.minLotSqFt;
    push({
      ruleId: "LOT-01",
      rule: "Lot size for the zone",
      calculated: sqft(input.lotSqFt),
      limit: `≥ ${sqft(zone.minLotSqFt)}`,
      status: ok ? "PASS" : "WARNING",
      curable: true,
      citation: zone.citation,
      note: ok ? undefined : (zone.note ?? "Many older lots are smaller. Ask whether yours is a legal lot of record."),
    });
  }

  // PARK-01 ------------------------------------------------------------------------------------------
  const spaces = r.parking.aduSpacesRequired;
  push({
    ruleId: "PARK-01",
    rule: "Parking for the unit",
    calculated: spaces === 0 ? "No extra space" : `${spaces} extra space${spaces === 1 ? "" : "s"}`,
    limit: spaces === 0 ? "None required" : r.parking.minOnSite !== undefined && r.parking.minOnSite < spaces ? r.parking.minOnSite === 0 ? "On the lot or the street" : `At least ${r.parking.minOnSite} on the lot` : "On the lot",
    status: spaces === 0 ? "PASS" : "WARNING",
    curable: false,
    citation: r.parking.citation,
    sourceUrl: r.parking.sourceUrl ?? defaultSource,
    note: r.parking.transitLabel,
    fix: spaces === 0 ? undefined : "Draw the parking on your site plan.",
  });

  // FIRE-01 ------------------------------------------------------------------------------------------
  if (r.fireSuppression && r.fireSuppression.triggerStructures.includes(input.aduType)) {
    const range = r.fireSuppression.estimatedCostRange;
    push({
      ruleId: "FIRE-01",
      rule: "Fire sprinklers",
      calculated: "Required for this kind of unit",
      limit: range ? `Budget ${usd(range[0])}–${usd(range[1])}` : "Ask an installer for a price",
      status: "WARNING",
      curable: true,
      citation: r.fireSuppression.citation,
      sourceUrl: r.fireSuppression.sourceUrl ?? defaultSource,
    });
  }

  // Verdict ---------------------------------------------------------------------------------------------
  const missing = input.aduSqFt <= 0 || input.lotSqFt <= 0 || input.houseSqFt <= 0;
  const blockers = rows.filter((x) => x.status === "BLOCKER");
  const hard = blockers.filter((x) => !x.curable);
  const reliefRows = blockers.filter((x) => x.curable);
  const needsRelief = reliefRows.length > 0;

  // Facts that traps, questions and open rules in the ruleset can depend on.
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

  const open = (r.askAgency ?? []).filter((a) => applies(a.when));
  for (const a of open) {
    push({ ruleId: a.ruleId, rule: a.rule, calculated: "Not checked", limit: "Ask", status: "ASK", curable: false, citation: a.citation, sourceUrl: a.sourceUrl ?? defaultSource, note: a.ask });
  }

  const verdict: Verdict = missing ? "INSUFFICIENT INFO" : hard.length ? "RESTRICTED" : needsRelief ? "CONDITIONAL / NEEDS VARIANCE" : "LIKELY ALLOWED";
  const sequence = lic.steps.filter((s) => s.when === "ALWAYS" || (s.when === "ZONING_RELIEF" && needsRelief) || (s.when === "RENTAL" && input.willRent));

  let summary: string;
  if (missing) {
    summary = `Enter the unit, house and lot sizes to check every ${r.jurisdictionName} rule.`;
  } else if (hard.length) {
    summary = `This ${unitWord} cannot be approved in ${input.zone} as described: ${hard.map((h) => lc(h.rule)).join("; ")}.${
      hard.some((h) => h.fix) ? ` ${hard.find((h) => h.fix)!.fix}` : ""
    }${hard.some((h) => h.ruleId === "OWN-01") && lic.ownerOccupancyWaivable === false ? ` The ${relief} cannot waive it.` : ""}`;
  } else if (needsRelief) {
    const n = reliefRows.length;
    summary = `${n} rule${n === 1 ? "" : "s"} would need approval from the ${relief}: ${reliefRows.map((x) => lc(x.rule)).join("; ")}. ${
      reliefRows.some((x) => x.fix) ? "Or change the plan: see each fix below." : "Everything else fits."
    }`;
  } else {
    const warn = rows.filter((x) => x.status === "WARNING").length;
    summary = `The ${unitWord} meets the ${r.jurisdictionName} rules checked here, with no hearing needed.${
      warn ? ` ${warn} item${warn === 1 ? "" : "s"} to confirm before you file.` : ""
    }${open.length ? ` ${open.length} rule${open.length === 1 ? "" : "s"} to ask about.` : ""}`;
  }

  // Questions ----------------------------------------------------------------------------------------------
  const questions: string[] = [...open.map((a) => a.ask), ...(r.questions ?? []).filter((q) => applies(q.when)).map((q) => q.text)];
  if (!r.fireSuppression) questions.push("Does the building code require sprinklers or a fire-rated wall between the two homes?");
  questions.push("Is the property in a historic district or another special zoning area?");

  // Traps ------------------------------------------------------------------------------------------------------
  const hiddenTraps: HiddenTrap[] = (r.traps ?? [])
    .filter((t) => applies(t.when))
    .map((t) => ({ title: t.title, explanation: t.explanation, ruleCitation: t.citation, estimatedCostImpact: t.costImpact, sourceUrl: t.sourceUrl ?? defaultSource }));

  // Checklist, in filing order --------------------------------------------------------------------------------------
  const feeOf = (st: SequenceStep): number | undefined => st.feeByTypeUsd?.[input.aduType] ?? st.feeUsd;
  const waitText = (st: SequenceStep) =>
    st.waitDays === undefined ? null : st.waitDaysMax !== undefined ? `${st.waitDays}–${st.waitDaysMax} days` : `${st.waitDays} days`;
  const actionChecklist: ChecklistStep[] = sequence.map((st, i) => ({
    stepNumber: i + 1,
    action: st.action,
    agency: st.agencyShort ?? st.agency,
    requiredFormOrDoc: st.document ?? `Ask ${st.agencyShort ?? st.agency} for its current checklist`,
    estimatedFee: feeOf(st) !== undefined ? usd(feeOf(st)!) : "Ask for the fee",
    proTip: [st.note, waitText(st) ? `Allow ${waitText(st)}.` : null, `Rule: ${st.citation}.`].filter(Boolean).join(" "),
  }));

  // Timeline ------------------------------------------------------------------------------------------------------------
  const timed = sequence.filter((st) => st.waitDays !== undefined);
  const untimed = sequence.filter((st) => st.waitDays === undefined);
  const lo = timed.reduce((n, st) => n + (st.waitDays ?? 0), 0);
  const hi = timed.reduce((n, st) => n + (st.waitDaysMax ?? st.waitDays ?? 0), 0);
  const weeks = (d: number) => Math.max(1, Math.round(d / 7));
  const agencies = (steps: SequenceStep[]) => [...new Set(steps.map((st) => st.agencyShort ?? st.agency))];
  const order = agencies(sequence).join(", then ");
  const estimatedTimeline = !sequence.length
    ? "No filing steps are listed for this project."
    : timed.length
      ? `${order}. Published waits add up to about ${weeks(lo)}${weeks(hi) > weeks(lo) ? `–${weeks(hi)}` : ""} week${weeks(hi) === 1 ? "" : "s"}${
          untimed.length ? `, plus review time at ${list(agencies(untimed)).replace(" or ", " and ")}` : ""
        }.`
      : `${order}. No review times are published in the rules; ask before you plan construction.${needsRelief ? " A hearing comes first." : ""}`;

  // Soft costs --------------------------------------------------------------------------------------------------------------
  const lines: FeeLine[] = sequence.map((st) => ({
    agency: st.agencyShort ?? st.agency,
    label: st.action,
    usd: feeOf(st) ?? null,
    approximate: false,
    waived: false,
    unknownText: `${st.agencyShort ?? st.agency}: ask for the fee`,
  }));
  const known = lines.filter((l) => l.usd !== null);
  const unpriced = [...new Set(lines.filter((l) => l.usd === null).map((l) => l.agency))];
  const fire = r.fireSuppression;
  const sprinklered = fire?.triggerStructures.includes(input.aduType) ?? false;
  const design = r.softCosts;
  const caughtRuleIds = design ? [...new Set(rows.filter((x) => (x.status === "WARNING" || x.status === "BLOCKER") && design.designRuleIds.includes(x.ruleId)).map((x) => x.ruleId))] : [];
  const softCostSummary: SoftCostSummary = {
    filingFees: {
      title: "Known filing fees",
      unsetValue: "Ask for the fee",
      lines,
      totalUsd: known.length ? known.reduce((n, l) => n + (l.usd ?? 0), 0) : null,
      approximate: false,
      note: unpriced.length ? `Not included: fees set by ${list(unpriced).replace(" or ", " and ")}.` : "Every filing step above has a published fee.",
    },
    hardware: fire
      ? sprinklered
        ? fire.estimatedCostRange
          ? { lowUsd: fire.estimatedCostRange[0], highUsd: fire.estimatedCostRange[1], label: "Fire sprinklers", note: `Required for this kind of unit (${fire.citation}).` }
          : { lowUsd: null, highUsd: null, unsetValue: "Required", label: "Fire sprinklers", note: `Required for this kind of unit (${fire.citation}). Ask an installer for a price.` }
        : { lowUsd: 0, highUsd: 0, label: "No sprinkler rule", note: `The sprinkler rule does not cover this kind of unit (${fire.citation}).` }
      : {
          lowUsd: null,
          highUsd: null,
          unsetValue: "Not checked",
          label: "Sprinklers and fire walls",
          note: "These come from the building code. Ask the permit office.",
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
  const raw = used.reduce((n, a) => n + a.points, model.base) - 3 * open.length;
  const clamped = Math.min(model.max, Math.max(model.min, raw));
  const bar = model.overrides.find((o) => o.id === "STATUTORY_BAR");
  let confidenceScore = clamped;
  let confidenceReason = `Base ${model.base}${used.length ? `: ${used.map((a) => `${a.reason} (${a.points > 0 ? "+" : ""}${a.points})`).join(", ")}` : ""}${
    open.length ? `, ${open.length} rule${open.length === 1 ? "" : "s"} not checked (−${3 * open.length})` : ""
  }${clamped !== raw ? `; held at ${clamped}` : ""}.`;
  if (bar && !missing && hard.length) {
    confidenceScore = bar.score;
    confidenceReason = `${bar.reason}: ${hard.map((h) => h.citation).join("; ")}.`;
  }

  const deterministicFlags: DeterministicFlag[] = rows.map((x) => ({
    ruleId: x.ruleId,
    status: x.status,
    label:
      x.status === "ASK"
        ? `${x.rule}. ${x.note ?? ""}`.trim()
        : `${x.rule}: ${x.calculated}. Limit: ${x.limit}.${x.status === "BLOCKER" ? (x.curable ? ` Needs ${relief} approval.` : "") : ""}${x.note && x.status !== "PASS" ? ` ${x.note}` : ""}`,
    detail:
      x.status === "ASK" ? (x.note ?? "") : `${x.calculated}. Limit: ${x.limit}.${x.status === "BLOCKER" && x.curable ? ` Needs ${relief} approval.` : ""}${x.note && x.status !== "PASS" ? ` ${x.note}` : ""}`,
    citation: x.citation,
    sourceUrl: x.sourceUrl,
    fix: x.fix,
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
