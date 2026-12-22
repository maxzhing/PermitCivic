/**
 * Open Zoning Compiler ruleset schema, version 1.
 *
 * One JSON file per jurisdiction under src/data/rulesets/<jurisdictionId>.json. The core fields
 * (jurisdiction, ordinance, zones, floorAreaRules, fireSuppression, parking, licensingAndSequence,
 * affordabilityWaiver, municipalCarveOuts) are what every jurisdiction must state. The optional
 * fields describe rules that exist in some codes and not others (a minimum house size, a separate
 * cap for accessory buildings, a use that is not allowed in a zone); the generic engine evaluates
 * them only when they are present. `extensions` holds jurisdiction-specific detail that the core
 * schema does not model, under a key that names its consumer.
 *
 * The machine-readable version of this schema is RULESET_JSON_SCHEMA in src/lib/rulesetSchema.ts,
 * served at /schemas/ruleset.schema.json. Both must change together.
 */

export const RULESET_SCHEMA_VERSION = "1.2.0";

/** Structure types, in the vocabulary the workbench and the site plan share. */
export type StructureType = "DETACHED" | "ATTACHED" | "GARAGE_CONVERSION";

/** What kind of house already stands on the lot. */
export type HouseFormId = "DETACHED" | "SEMI_DETACHED" | "ROW";

/** A page or document a reader can open to check a rule. */
export interface SourceLink {
  label: string;
  url: string;
}

/** How a code treats an accessory unit in a zone. */
export type Permission = "BY_RIGHT" | "SPECIAL_EXCEPTION" | "NOT_PERMITTED";

/**
 * How far a value was checked:
 * VERIFIED_PRIMARY: read in the official text, cited to the section.
 * MAINTAINER_CONFIRMED: confirmed by the dataset maintainer; the official text was not read here.
 * UNVERIFIED: from secondary sources; do not rely on it without checking.
 */
export type Verification = "VERIFIED_PRIMARY" | "MAINTAINER_CONFIRMED" | "UNVERIFIED";

export interface OrdinanceStamp {
  /** The ordinance or code edition the rules are compiled from. */
  code: string;
  /** ISO date the ordinance (or the code edition) was enacted or published. */
  enactedDate: string;
  /** ISO date it took effect. */
  effectiveDate: string;
  /** ISO date a person last compared this file with the sources. */
  lastReviewed: string;
  sourceUrls: string[];
}

/** One line of a setback table that depends on how tall the accessory building is. */
export interface SetbackStep {
  /** Applies to buildings up to this height; null for anything taller. */
  upToHeightFt: number | null;
  /** Applies only up to this many stories. */
  upToStories?: number;
  sideFt: number;
  /** "HEIGHT" when the building must stand as far from the rear line as it is tall. */
  rearFt: number | "HEIGHT";
}

export interface ZoneRule {
  label: string;
  /** Minimum lot area, or null when the zone sets none. In codes where this governs only new lots, say so in `note`. */
  minLotSqFt: number | null;
  /** Maximum lot coverage (lot occupancy) for the house and the accessory building together; null when the zone sets none. */
  maxLotCoveragePct: number | null;
  /** The code leaves accessory units out of lot coverage. */
  coverageExcludesUnit?: boolean;
  /** Lot coverage for single-family row houses where the code sets a different figure. */
  rowHouseCoveragePct?: number;
  /** Accessory-building setback from a side lot line. */
  sideSetbackFt: number;
  /** Side yard for a semi-detached house where the code sets a different figure. */
  semiDetachedSideSetbackFt?: number;
  /** Accessory-building setback from the rear lot line. */
  rearSetbackFt: number;
  /** Setbacks that change with height, lowest first. They replace sideSetbackFt and rearSetbackFt when present. */
  setbackSteps?: SetbackStep[];
  /** Setbacks grow by `addFtPerFt` for each foot of height above `aboveHeightFt`. */
  setbackGrowth?: { aboveHeightFt: number; addFtPerFt: number };
  /** Depth of the required rear yard, for codes that cap how much of it accessory buildings may cover. */
  requiredRearYardFt?: number;
  /** Footprint allowance for an accessory building in this zone, when it differs by zone. */
  accessoryFootprintSqFt?: number;
  /** Accessory-building height; null when the zone sets none. */
  maxHeightFt: number | null;
  /** Stories in an accessory building; 1.5 is a story and a half. */
  maxStories?: number;
  /** Smallest lot that may hold a unit in a separate building by right; smaller lots need approval from the relief body. */
  minLotForAccessoryUnitSqFt?: number;
  minLotForAccessoryUnitCitation?: string;
  /** Which of accessoryBuilding.permanentAccess.options count in this zone; all of them when absent. */
  accessOptionIds?: string[];
  /** Minimum gross floor area of the house before an accessory unit may be added inside it. */
  minPrincipalGfaSqFt?: number;
  minPrincipalGfaCitation?: string;
  /** Whether an accessory unit is allowed, by placement. Absent means by right in both. */
  permission?: {
    inDwelling: Permission;
    accessoryBuilding: Permission;
    /** An accessory building that already existed on this ISO date may hold a unit by right. */
    accessoryBuildingByRightIfBuiltBefore?: string;
    /** The second unit is a principal dwelling unit (a flat), not an accessory unit, so accessory-unit rules do not apply. */
    secondUnitIsPrincipal?: boolean;
    citation: string;
    note?: string;
  };
  citation: string;
  note?: string;
}

export interface FloorAreaRules {
  /** The unit may not exceed this share of the measuring basis; null when there is no percentage limit. */
  maxPctOfPrimary: number | null;
  /** An absolute cap in sq ft, or null when there is none. */
  hardCapSqFt: number | null;
  /** A different limit when the house is smaller than `underSqFt`. */
  smallHouse?: {
    underSqFt: number;
    maxPctOfPrimary: number | null;
    hardCapSqFt: number | null;
    /** Structure types it covers; all of appliesTo when absent. */
    appliesTo?: StructureType[];
  };
  /** A unit that takes up only the basement may use all of it. */
  wholeBasementAllowed?: boolean;
  /** Above this size the unit needs approval from the relief body, even inside the limits above. */
  byRightMaxSqFt?: number;
  byRightCitation?: string;
  /** Whether the relief body can allow a larger unit. RELIEF when absent. */
  overLimit?: "RELIEF" | "NOT_PERMITTED";
  /** True when an earlier absolute cap was repealed (MoCo's 1,200 sq ft limit). */
  legacyCapRemoved?: boolean;
  /**
   * PRIMARY_DWELLING: unit area / main house area (the unit is not part of the house).
   * WHOLE_HOUSE: unit area / gross floor area of the whole house, unit included.
   * COMBINED: unit area / (main house area + unit area).
   * HOUSE_FOOTPRINT: unit footprint / main house footprint.
   */
  basis: "PRIMARY_DWELLING" | "WHOLE_HOUSE" | "COMBINED" | "HOUSE_FOOTPRINT";
  /** What the code counts as the size of the house, as a form label. */
  houseAreaLabel?: string;
  appliesTo: StructureType[];
  citation: string;
  note?: string;
  sourceUrl?: string;
}

export interface AccessoryBuildingRules {
  /** Fixed footprint allowance in sq ft. */
  maxFootprintSqFt: number | null;
  /** Footprint allowance as a share of the required rear yard area; the larger allowance governs. */
  maxFootprintPctOfRequiredRearYard: number | null;
  /** Footprint allowance as a share of the house's footprint; the larger allowance governs. */
  maxFootprintPctOfHouseFootprint?: number;
  /** A ceiling on top of the allowances: the footprint may never exceed this share of the house's footprint. */
  footprintCeilingPctOfHouse?: number;
  footprintCeilingCitation?: string;
  /** Share of the required rear yard that all accessory buildings together may cover. */
  maxRearYardCoveragePct?: number;
  rearYardCoverageCitation?: string;
  /** Cap on the footprint of all accessory buildings together, by lot size, smallest lots first. */
  combinedFootprintTiers?: { upToLotSqFt: number | null; maxSqFt: number }[];
  combinedFootprintCitation?: string;
  /** Clear distance between the house and the accessory building. */
  minDistanceFromHouseFt?: number;
  /** The accessory building may not be taller than the house. */
  notTallerThanHouse?: boolean;
  maxStories: number | null;
  permanentAccess: {
    options: { id: string; label: string }[];
    /** What happens without one of the options. */
    otherwise: Permission;
    citation: string;
  } | null;
  citation: string;
  sourceUrl?: string;
}

export interface FireSuppressionRules {
  triggerStructures: StructureType[];
  /** Typical installed cost, low and high, in USD; null when no figure is compiled. */
  estimatedCostRange: [number, number] | null;
  citation: string;
  sourceUrl?: string;
}

export interface ParkingRules {
  /** Spaces the accessory unit adds outside any exemption area. */
  aduSpacesRequired: number;
  /** Spaces that must be on the lot when street frontage can count for the rest. */
  minOnSite?: number;
  /** Radius of the transit exemption, or null when no exemption applies to these zones. */
  transitExemptRadiusMiles: number | null;
  transitLabel: string;
  citation: string;
  sourceUrl?: string;
}

export interface SequenceStep {
  order: number;
  agency: string;
  action: string;
  /** Minimum calendar days this step holds up the next one (a notice period or a typical review). */
  waitDays?: number;
  /** Upper end of a review range, when the source gives one. */
  waitDaysMax?: number;
  /** Published fee for the step, when the source gives one. */
  feeUsd?: number;
  /** Published fee by structure type, when it depends on what is built. */
  feeByTypeUsd?: Partial<Record<StructureType, number>>;
  /** ALWAYS, or only when the project needs zoning relief, or only when the unit will be rented. */
  when: "ALWAYS" | "ZONING_RELIEF" | "RENTAL";
  citation: string;
  /** Short agency name for the checklist badge, e.g. DOB. Defaults to `agency`. */
  agencyShort?: string;
  /** What to bring, when the source names a form or document. */
  document?: string;
  note?: string;
  sourceUrl?: string;
}

export interface LicensingAndSequence {
  steps: SequenceStep[];
  ownerOccupancyRequired: boolean;
  /** ALWAYS: for as long as the unit exists. AT_APPROVAL: when the unit is approved. ALWAYS when absent. */
  ownerOccupancyTiming?: "ALWAYS" | "AT_APPROVAL";
  /** True when the board that grants relief may not waive owner occupancy. */
  ownerOccupancyWaivable?: boolean;
  ownerOccupancyCitation: string;
  ownerOccupancySourceUrl?: string;
  /** null when the jurisdiction sets no per-owner cap. */
  maxAdusPerOwner: number | null;
  maxAdusPerOwnerCitation?: string;
}

export interface AffordabilityWaiver {
  maxAmiPct: number;
  termYears: number;
  waivedFees: string[];
  citation: string;
}

export interface MunicipalCarveOut {
  name: string;
  /** full: the municipality runs its own zoning; licensing_only: county zoning, municipal licensing. */
  scope: "full" | "licensing_only";
  note: string;
}

/**
 * Project facts a trap or question can depend on. A rule with several conditions applies only
 * when all of them hold.
 */
export type Condition =
  | "ALWAYS"
  | "ZONING_RELIEF"
  | "RENTAL"
  | "DETACHED"
  | "ATTACHED"
  | "ROW_HOUSE"
  | "NOT_OWNER_OCCUPIED"
  | "ACCESSORY_APARTMENT"
  | "SECOND_PRINCIPAL_UNIT";
export const CONDITIONS: readonly Condition[] = [
  "ALWAYS",
  "ZONING_RELIEF",
  "RENTAL",
  "DETACHED",
  "ATTACHED",
  "ROW_HOUSE",
  "NOT_OWNER_OCCUPIED",
  "ACCESSORY_APARTMENT",
  "SECOND_PRINCIPAL_UNIT",
];

/** A rule in the code that is easy to miss and costs time or money when it is. */
export interface Trap {
  title: string;
  explanation: string;
  citation: string;
  sourceUrl?: string;
  costImpact: string;
  when: Condition[];
}

/** A question for the zoning administrator or inspector, shown when its conditions hold. */
export interface Question {
  text: string;
  when: Condition[];
}

/** A one-click scenario for the workbench. Areas in square feet, lengths in feet. */
export interface Preset {
  label: string;
  zone: string;
  aduType: StructureType;
  houseForm: "DETACHED" | "SEMI_DETACHED" | "ROW";
  aduSqFt: number;
  houseSqFt: number;
  lotSqFt: number;
  lotWidthFt: number;
  /** 1, 1.5 or 2. */
  accessoryStories: number;
  accessoryHeightFt: number;
  /** Bedrooms in the unit, for codes that cap them. */
  bedrooms?: number;
  /** Footprint of the house, when it is not half the floor area. */
  houseFootprintSqFt?: number;
  /** The unit takes up only the basement. */
  wholeBasement?: boolean;
  /** A permanent-access option id from accessoryBuilding, or "NONE". */
  access: string;
  ownerOccupied: boolean;
  accessoryBuildingExisting: boolean;
  willRent: boolean;
}

/** Ids the generic engine knows; a ruleset may tune their points. */
export type ConfidenceAdjustmentId =
  | "SITE_GEOMETRY"
  | "ADU_SIZE"
  | "LOT_WIDTH"
  | "PRIMARY_SOURCE"
  | "UNVERIFIED_STEPS"
  | "BUILDING_CODE_NOT_COMPILED";
export type ConfidenceOverrideId = "STATUTORY_BAR";

/**
 * Additive confidence score: how complete and verifiable the inputs and the compiled rules are,
 * not the probability of approval. Omit it to use DEFAULT_CONFIDENCE_MODEL in the generic engine.
 */
export interface ConfidenceModel {
  base: number;
  min: number;
  max: number;
  adjustments: { id: ConfidenceAdjustmentId; points: number; reason: string }[];
  overrides: { id: ConfidenceOverrideId; score: number; reason: string }[];
}

/** Planning estimates for the cost strip; label them as estimates. */
export interface SoftCostEstimates {
  /** Typical architect fees to redraw a permit set when a design-level rule fails at plan review. */
  designRevisionAvoidedUsd: { low: number; high: number };
  note: string;
  /** Rule ids whose WARNING or BLOCKER counts as a design-level catch. */
  designRuleIds: string[];
}

export interface Ruleset {
  $schema?: string;
  schemaVersion: string;
  jurisdictionId: string;
  jurisdictionName: string;
  /** Two-letter postal code; DC for the District of Columbia. */
  state: string;
  /** Version of this file, independent of the ordinance. */
  rulesetVersion: string;
  ordinance: OrdinanceStamp;
  verification: {
    status: Verification;
    notes: string[];
    /** JSON paths (dot notation) whose values are not VERIFIED_PRIMARY, with the reason. */
    unverified: { path: string; reason: string }[];
  };
  /** Labels for the structure types this jurisdiction's workbench offers. */
  structureTypes: Partial<Record<StructureType, string>>;
  zones: Record<string, ZoneRule>;
  floorAreaRules: FloorAreaRules;
  accessoryBuilding: AccessoryBuildingRules | null;
  /** null when no verified sprinkler trigger is compiled for this jurisdiction. */
  fireSuppression: FireSuppressionRules | null;
  parking: ParkingRules;
  licensingAndSequence: LicensingAndSequence;
  affordabilityWaiver: AffordabilityWaiver | null;
  municipalCarveOuts: MunicipalCarveOut[];
  disclaimer: string;
  /** Which kinds of house may have a unit, by placement. Any kind when absent. */
  houseForms?: { inDwelling: HouseFormId[]; accessoryBuilding: HouseFormId[]; citation: string; note?: string; sourceUrl?: string };
  /** Limits on who lives in the unit. */
  occupancy?: { maxBedrooms?: number; maxPeople?: number; citation: string; sourceUrl?: string };
  /** Rules the code sets but this file does not hold. They show as ASK, never as passed. */
  askAgency?: { ruleId: string; rule: string; ask: string; citation: string; when: Condition[]; sourceUrl?: string }[];
  /** Named sources, shown with the results and on the home page. The first one backs any rule without its own link. */
  sources?: SourceLink[];
  /** Neighborhoods and towns the rules cover, so a search for one finds this file. */
  coversPlaces?: string[];
  /** Assumptions for the lot drawing only; never used as a rule. */
  drawing?: { frontYardFt: number };
  /** Short stamp for the header pill and the switcher, e.g. "11 DCMR • ZR16". */
  shortLabel?: string;
  /** Who grants zoning relief, e.g. "Board of Zoning Adjustment". */
  reliefBody?: string;
  presets?: Preset[];
  traps?: Trap[];
  questions?: Question[];
  confidenceModel?: ConfidenceModel;
  softCosts?: SoftCostEstimates;
  extensions?: Record<string, unknown>;
}
