import type { HouseFormId, Ruleset, StructureType, ZoneRule } from "@/types/ruleset";

/**
 * The arithmetic of the local rules: allowances, setbacks, caps. Shared by the rule engine on the
 * server and the live form and lot drawing in the browser, so the two can never disagree.
 * Imports types only.
 */

export type HouseForm = HouseFormId;
export const HOUSE_FORM_LABELS: Record<HouseForm, string> = {
  DETACHED: "Detached house",
  SEMI_DETACHED: "Semi-detached house",
  ROW: "Row house",
};

export interface GenericInputs {
  jurisdictionId: string;
  zone: string;
  aduType: StructureType;
  /** Gross floor area of the unit. */
  aduSqFt: number;
  /** Gross floor area of the house. Where the code measures the whole house, the unit is included. */
  houseSqFt: number;
  /** Footprint of the house. 0 = not entered; half the floor area is used. */
  houseFootprintSqFt: number;
  lotSqFt: number;
  lotWidthFt: number;
  houseForm: HouseForm;
  /** Stories of the building that holds the unit (separate building only): 1, 1.5 or 2. */
  accessoryStories: number;
  /** Height of that building in feet. */
  accessoryHeightFt: number;
  /** Footprint of other sheds and garages on the lot. */
  otherAccessorySqFt: number;
  /** Bedrooms in the unit. 0 = not entered. */
  bedrooms: number;
  /** The unit takes up only the basement. */
  wholeBasement: boolean;
  /** Permanent access option id from the ruleset, or "NONE". */
  access: string;
  ownerOccupied: boolean;
  /** The accessory building already stands and predates the ruleset's by-right cutoff date. */
  accessoryBuildingExisting: boolean;
  willRent: boolean;
}

/** The permanent-access routes that count in this zone. */
export function accessOptionsFor(r: Ruleset, zone: ZoneRule): { id: string; label: string }[] {
  const options = r.accessoryBuilding?.permanentAccess?.options ?? [];
  return zone.accessOptionIds ? options.filter((o) => zone.accessOptionIds!.includes(o.id)) : options;
}

/** The lot coverage cap for this house form, or null when the zone sets none. */
export function coverageCapFor(zone: ZoneRule, form: HouseForm): number | null {
  return form === "ROW" && zone.rowHouseCoveragePct !== undefined ? zone.rowHouseCoveragePct : zone.maxLotCoveragePct;
}

/** Accessory-building footprint allowance: the largest of the allowances the code gives. */
export function accessoryAllowance(r: Ruleset, zone: ZoneRule, lotWidthFt: number, houseFootprintSqFt = 0): number | null {
  const ab = r.accessoryBuilding;
  if (!ab) return null;
  const yard = zone.requiredRearYardFt ?? zone.rearSetbackFt;
  const allowance = Math.max(
    zone.accessoryFootprintSqFt ?? ab.maxFootprintSqFt ?? 0,
    ab.maxFootprintPctOfRequiredRearYard !== null && lotWidthFt > 0 ? (ab.maxFootprintPctOfRequiredRearYard / 100) * yard * lotWidthFt : 0,
    ab.maxFootprintPctOfHouseFootprint !== undefined ? (ab.maxFootprintPctOfHouseFootprint / 100) * houseFootprintSqFt : 0,
  );
  return allowance > 0 ? allowance : null;
}

/**
 * The side and rear setbacks for a separate building of this height. When the height is not
 * entered, the row for the tallest building applies, so the answer is never too generous.
 */
export function accessorySetbacks(zone: ZoneRule, heightFt: number, stories: number, form: HouseForm): { sideFt: number; rearFt: number } {
  const h = heightFt > 0 ? heightFt : (zone.maxHeightFt ?? 25);
  let sideFt = form === "SEMI_DETACHED" ? (zone.semiDetachedSideSetbackFt ?? zone.sideSetbackFt) : zone.sideSetbackFt;
  let rearFt = zone.rearSetbackFt;
  if (zone.setbackSteps?.length) {
    const fits = zone.setbackSteps.find((s) => (s.upToHeightFt === null || h <= s.upToHeightFt) && (s.upToStories === undefined || stories <= s.upToStories));
    const step = fits ?? zone.setbackSteps[zone.setbackSteps.length - 1]!;
    sideFt = step.sideFt;
    rearFt = step.rearFt === "HEIGHT" ? Math.ceil(h) : step.rearFt;
  }
  if (zone.setbackGrowth && h > zone.setbackGrowth.aboveHeightFt) {
    const extra = (h - zone.setbackGrowth.aboveHeightFt) * zone.setbackGrowth.addFtPerFt;
    sideFt += extra;
    rearFt += extra;
  }
  return { sideFt, rearFt };
}

/** The floor area limit for this unit, in sq ft, with the parts that make it up. */
export function floorAreaLimit(r: Ruleset, input: Pick<GenericInputs, "aduType" | "houseSqFt">, houseFootprintSqFt: number) {
  const fa = r.floorAreaRules;
  const sh = fa.smallHouse;
  const small = Boolean(sh && input.houseSqFt > 0 && input.houseSqFt < sh.underSqFt && (!sh.appliesTo || sh.appliesTo.includes(input.aduType)));
  const pct = small ? sh!.maxPctOfPrimary : fa.maxPctOfPrimary;
  const cap = small ? sh!.hardCapSqFt : fa.hardCapSqFt;
  let pctLimit: number | null = null;
  if (pct !== null) {
    const share = pct / 100;
    if (fa.basis === "HOUSE_FOOTPRINT") pctLimit = houseFootprintSqFt > 0 ? share * houseFootprintSqFt : null;
    else if (input.houseSqFt > 0) pctLimit = fa.basis === "COMBINED" ? (share / (1 - share)) * input.houseSqFt : share * input.houseSqFt;
  }
  const parts = [pctLimit, cap].filter((x): x is number => x !== null);
  return { small, pct, cap, pctLimit, limit: parts.length ? Math.min(...parts) : null };
}
