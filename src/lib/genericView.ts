import type { GenericRulesetView } from "@/components/GenericWorkbench";
import { BENCHMARK_JURISDICTION, JURISDICTION_IDS, rulesetFor, shortLabelOf, structureTypesOf, type JurisdictionId } from "./rulesets";

/** The form data the generic workbench needs for one ruleset, built at build time on the server. */
export function genericViewFor(id: JurisdictionId): GenericRulesetView {
  const r = rulesetFor(id);
  return {
    jurisdictionId: id,
    jurisdictionName: r.jurisdictionName,
    shortLabel: shortLabelOf(r),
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
    presets: r.presets ?? [],
  };
}

/** Every registered jurisdiction except the benchmark, which keeps its own workbench. */
export const GENERIC_VIEWS: GenericRulesetView[] = JURISDICTION_IDS.filter((j) => j !== BENCHMARK_JURISDICTION).map(genericViewFor);

/** Switcher entries, benchmark first, in registry order. */
export const JURISDICTION_OPTIONS = JURISDICTION_IDS.map((id) => {
  const r = rulesetFor(id);
  return { id, label: r.jurisdictionName, shortLabel: shortLabelOf(r) };
});
