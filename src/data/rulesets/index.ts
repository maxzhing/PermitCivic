/**
 * Registry of bundled rulesets. Each jurisdiction is one JSON file in this folder plus one import
 * and one entry below. `npm run new-jurisdiction -- <id> "<Name>" <ST>` writes both for you; the
 * markers tell it where.
 */
import dcWashington from "./dc-washington.json";
import mdMontgomeryCounty from "./md-montgomery-county.json";
import mdHowardCounty from "./md-howard-county.json";
import vaFairfaxCounty from "./va-fairfax-county.json";
import vaArlingtonCounty from "./va-arlington-county.json";
import vaFallsChurch from "./va-falls-church.json";
import mdFrederickCounty from "./md-frederick-county.json";
import mdCarrollCounty from "./md-carroll-county.json";
import mdAnneArundelCounty from "./md-anne-arundel-county.json";
import mdRockville from "./md-rockville.json";
// new-jurisdiction: imports

export const RULESET_FILES: { file: string; data: unknown }[] = [
  { file: "md-montgomery-county.json", data: mdMontgomeryCounty },
  { file: "dc-washington.json", data: dcWashington },
  { file: "md-rockville.json", data: mdRockville },
  { file: "va-arlington-county.json", data: vaArlingtonCounty },
  { file: "va-fairfax-county.json", data: vaFairfaxCounty },
  { file: "va-falls-church.json", data: vaFallsChurch },
  { file: "md-howard-county.json", data: mdHowardCounty },
  { file: "md-frederick-county.json", data: mdFrederickCounty },
  { file: "md-anne-arundel-county.json", data: mdAnneArundelCounty },
  { file: "md-carroll-county.json", data: mdCarrollCounty },
  // new-jurisdiction: entries
];
