import dcJson from "@/data/rulesets/dc-washington.json";
import mocoJson from "@/data/rulesets/md-montgomery-county.json";
import type { Ruleset, StructureType } from "@/types/ruleset";
import { validateAgainstSchema } from "./rulesetSchema";
import { RULESET_TEMPLATE } from "./rulesetTemplate";

/**
 * The bundled jurisdiction rulesets. Each file is validated against the JSON Schema when this
 * module loads, so a malformed ruleset fails `npm run build` (the home page imports it during
 * static generation) instead of reaching a user.
 */
export const JURISDICTION_IDS = ["md-montgomery-county", "dc-washington"] as const;
export type JurisdictionId = (typeof JURISDICTION_IDS)[number];
export const DEFAULT_JURISDICTION: JurisdictionId = "md-montgomery-county";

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
  return r;
}

export const RULESETS: Record<JurisdictionId, Ruleset> = {
  "md-montgomery-county": load(mocoJson, "src/data/rulesets/md-montgomery-county.json"),
  "dc-washington": load(dcJson, "src/data/rulesets/dc-washington.json"),
};

// The template offered in the "add a city" drawer must itself pass, so it is checked the same way.
load(RULESET_TEMPLATE, "src/lib/rulesetTemplate.ts");

export function isJurisdictionId(v: string): v is JurisdictionId {
  return (JURISDICTION_IDS as readonly string[]).includes(v);
}

export function structureTypesOf(r: Ruleset): StructureType[] {
  return (["DETACHED", "ATTACHED", "GARAGE_CONVERSION"] as const).filter((t) => r.structureTypes[t]);
}

/** Counts used by the live telemetry strip: every value is read from the bundled files. */
export function rulesetTelemetry() {
  let zones = 0;
  let citedRules = 0;
  let unverified = 0;
  for (const r of Object.values(RULESETS)) {
    const z = Object.keys(r.zones).length;
    zones += z;
    // A zone contributes its lot, coverage, setback and height rules (5) plus a permission rule
    // when the code states one; the jurisdiction-wide rules are counted once each.
    const zoneRules = Object.values(r.zones).reduce((n, zone) => n + 5 + (zone.permission ? 1 : 0) + (zone.minPrincipalGfaSqFt !== undefined ? 1 : 0), 0);
    const wide =
      1 + // floor area
      (r.accessoryBuilding ? 1 : 0) +
      (r.fireSuppression ? 1 : 0) +
      1 + // parking
      r.licensingAndSequence.steps.length +
      1 + // owner occupancy
      (r.licensingAndSequence.maxAdusPerOwner !== null ? 1 : 0) +
      (r.affordabilityWaiver ? 1 : 0) +
      r.municipalCarveOuts.length;
    citedRules += zoneRules + wide;
    unverified += r.verification.unverified.length;
  }
  return { jurisdictions: JURISDICTION_IDS.length, zones, citedRules, unverified };
}
