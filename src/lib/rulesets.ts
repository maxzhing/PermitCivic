import { RULESET_FILES } from "@/data/rulesets";
import type { Ruleset, StructureType } from "@/types/ruleset";
import { validateAgainstSchema } from "./rulesetSchema";
import { RULESET_TEMPLATE } from "./rulesetTemplate";
import { STATE_LAWS } from "./stateLaws";

/**
 * The bundled jurisdiction rulesets, from the registry in src/data/rulesets/index.ts. Each file is
 * validated against the JSON Schema when this module loads, so a malformed ruleset fails
 * `npm run build` (the home page imports it during static generation) instead of reaching a user.
 */
export type JurisdictionId = string;

/** Montgomery County runs its own benchmark engine; every other id runs the generic engine. */
export const BENCHMARK_JURISDICTION = "md-montgomery-county";
export const DEFAULT_JURISDICTION: JurisdictionId = BENCHMARK_JURISDICTION;

function load(raw: unknown, file: string): Ruleset {
  const issues = validateAgainstSchema(raw);
  if (issues.length) {
    throw new Error(`${file} does not match the ruleset schema:\n${issues.map((i) => `  ${i.path} ${i.message}`).join("\n")}`);
  }
  const r = raw as Ruleset;
  const zoneIds = Object.keys(r.zones);
  if (!zoneIds.length) throw new Error(`${file}: no zones`);
  const orders = r.licensingAndSequence.steps.map((s) => s.order);
  if (orders.some((o, i) => o !== i + 1)) throw new Error(`${file}: licensingAndSequence.steps must be numbered 1..n in order`);
  for (const t of r.floorAreaRules.appliesTo) {
    if (!(t in r.structureTypes)) throw new Error(`${file}: floorAreaRules.appliesTo names ${t}, which structureTypes does not offer`);
  }
  const accessIds = new Set(["NONE", ...(r.accessoryBuilding?.permanentAccess?.options.map((o) => o.id) ?? [])]);
  for (const p of r.presets ?? []) {
    if (!(p.zone in r.zones)) throw new Error(`${file}: preset "${p.label}" names zone ${p.zone}, which zones does not define`);
    if (!(p.aduType in r.structureTypes)) throw new Error(`${file}: preset "${p.label}" uses ${p.aduType}, which structureTypes does not offer`);
    if (!accessIds.has(p.access)) throw new Error(`${file}: preset "${p.label}" names access ${p.access}, which is not a permanentAccess option`);
  }
  return r;
}

const loaded = RULESET_FILES.map(({ file, data }) => {
  const r = load(data, `src/data/rulesets/${file}`);
  if (`${r.jurisdictionId}.json` !== file) throw new Error(`src/data/rulesets/${file}: jurisdictionId must match the file name (${r.jurisdictionId}.json)`);
  return r;
});

export const RULESETS: Record<JurisdictionId, Ruleset> = Object.fromEntries(loaded.map((r) => [r.jurisdictionId, r]));
export const JURISDICTION_IDS: readonly JurisdictionId[] = loaded.map((r) => r.jurisdictionId);
if (!JURISDICTION_IDS.includes(BENCHMARK_JURISDICTION)) throw new Error(`The ${BENCHMARK_JURISDICTION} benchmark ruleset is missing from src/data/rulesets/index.ts`);

// The template offered by the scaffold script and the schema drawer must itself pass.
load(RULESET_TEMPLATE, "src/data/ruleset-template.json");

/** The ruleset for an id; throws for an id that is not registered. */
export function rulesetFor(id: JurisdictionId): Ruleset {
  const r = RULESETS[id];
  if (!r) throw new Error(`No ruleset registered for ${id}`);
  return r;
}

export function isJurisdictionId(v: string): v is JurisdictionId {
  return JURISDICTION_IDS.includes(v);
}

export function structureTypesOf(r: Ruleset): StructureType[] {
  return (["DETACHED", "ATTACHED", "GARAGE_CONVERSION"] as const).filter((t) => r.structureTypes[t]);
}

/** Short stamp for the header pill and the switcher. */
export function shortLabelOf(r: Ruleset): string {
  return r.shortLabel ?? `${r.ordinance.code.split(/[,;(]/)[0]!.trim()} • ${r.ordinance.effectiveDate.slice(0, 4)}`;
}

/** Counts used by the live telemetry strip: every value is read from the bundled files. */
export function rulesetTelemetry() {
  let zones = 0;
  let citedRules = 0;
  let unverified = 0;
  for (const r of Object.values(RULESETS)) {
    const z = Object.keys(r.zones).length;
    zones += z;
    // Count only what a file really states: a null means the code sets no such rule.
    const zoneRules = Object.values(r.zones).reduce(
      (n, zone) =>
        n +
        1 + // setbacks
        [zone.minLotSqFt, zone.maxLotCoveragePct, zone.maxHeightFt].filter((x) => x !== null).length +
        [zone.permission, zone.minPrincipalGfaSqFt, zone.minLotForAccessoryUnitSqFt].filter((x) => x !== undefined).length,
      0,
    );
    const wide =
      1 + // floor area
      (r.accessoryBuilding ? 1 : 0) +
      (r.fireSuppression ? 1 : 0) +
      1 + // parking
      r.licensingAndSequence.steps.length +
      1 + // owner occupancy
      (r.licensingAndSequence.maxAdusPerOwner !== null ? 1 : 0) +
      (r.affordabilityWaiver ? 1 : 0) +
      r.municipalCarveOuts.length +
      (r.occupancy ? 1 : 0) +
      (r.houseForms ? 1 : 0);
    citedRules += zoneRules + wide;
    unverified += r.verification.unverified.length;
  }
  const states = Object.values(STATE_LAWS);
  for (const s of states) {
    citedRules += s.rules.length;
    unverified += s.unverified.length;
  }
  return { jurisdictions: JURISDICTION_IDS.length, states: states.length, zones, citedRules, unverified };
}
