/**
 * Registry of bundled rulesets. Each jurisdiction is one JSON file in this folder plus one import
 * and one entry below. `npm run new-jurisdiction -- <id> "<Name>" <ST>` writes both for you; the
 * markers tell it where.
 */
import dcWashington from "./dc-washington.json";
import mdMontgomeryCounty from "./md-montgomery-county.json";
// new-jurisdiction: imports

export const RULESET_FILES: { file: string; data: unknown }[] = [
  { file: "md-montgomery-county.json", data: mdMontgomeryCounty },
  { file: "dc-washington.json", data: dcWashington },
  // new-jurisdiction: entries
];
