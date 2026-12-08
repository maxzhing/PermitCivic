import templateJson from "@/data/ruleset-template.json";
import type { Ruleset } from "@/types/ruleset";

/**
 * The starting file for a new jurisdiction: scripts/new-jurisdiction.mjs copies
 * src/data/ruleset-template.json, and the schema drawer offers the same JSON. Every value is a
 * placeholder to replace from the code. src/lib/rulesets.ts validates it at build time, so the
 * template always passes the validator.
 */
export const RULESET_TEMPLATE = templateJson as unknown as Ruleset;
