import type { GenericRulesetView } from "@/components/GenericWorkbench";
import { JURISDICTION_IDS, RULESETS, structureTypesOf, type JurisdictionId } from "./rulesets";

/** The form data the generic workbench needs for one ruleset, built at build time on the server. */
export function genericViewFor(id: Exclude<JurisdictionId, "md-montgomery-county">): GenericRulesetView {
  const r = RULESETS[id];
  return {
    jurisdictionId: id,
    jurisdictionName: r.jurisdictionName,
    rulesetVersion: r.rulesetVersion,
    ordinance: r.ordinance.code,
    effectiveDate: r.ordinance.effectiveDate,
    lastReviewed: r.ordinance.lastReviewed,
    sourceUrls: r.ordinance.sourceUrls,
    verificationNotes: r.verification.notes,
    structureTypes: structureTypesOf(r).map((t) => ({ id: t, label: r.structureTypes[t]! })),
    zones: Object.entries(r.zones).map(([zid, z]) => ({
      id: zid,
      label: z.label,
      minLotSqFt: z.minLotSqFt,
      coveragePct: z.maxLotCoveragePct,
      rowCoveragePct: z.rowHouseCoveragePct ?? null,
      sideSetbackFt: z.sideSetbackFt,
      rearSetbackFt: z.rearSetbackFt,
      maxHeightFt: z.maxHeightFt,
      maxStories: z.maxStories ?? null,
      inDwelling: z.permission?.inDwelling ?? "BY_RIGHT",
      accessoryBuilding: z.permission?.accessoryBuilding ?? "BY_RIGHT",
      byRightIfBuiltBefore: z.permission?.accessoryBuildingByRightIfBuiltBefore ?? null,
      secondUnitIsPrincipal: z.permission?.secondUnitIsPrincipal ?? false,
      note: z.note ?? null,
    })),
    accessOptions: r.accessoryBuilding?.permanentAccess?.options ?? [],
    accessoryAllowance: {
      fixedSqFt: r.accessoryBuilding?.maxFootprintSqFt ?? null,
      pctOfRearYard: r.accessoryBuilding?.maxFootprintPctOfRequiredRearYard ?? null,
    },
  };
}

export const GENERIC_VIEWS: GenericRulesetView[] = JURISDICTION_IDS.filter((j): j is Exclude<JurisdictionId, "md-montgomery-county"> => j !== "md-montgomery-county").map(genericViewFor);
