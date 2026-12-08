#!/usr/bin/env node
// Scaffold a new jurisdiction:
//
//   npm run new-jurisdiction -- va-arlington "Arlington County, VA" VA
//
// Writes src/data/rulesets/<id>.json from src/data/ruleset-template.json with the id, name, state
// and today's date filled in, and registers it in src/data/rulesets/index.ts. The new city then
// appears in the workbench switcher, gets /data/rulesets/<id>.json, and runs on the generic engine.
// Replace every placeholder value from the code itself, cite each section, and list anything you
// took from a secondary source under verification.unverified. `npm run build` validates the file.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [id, name, state] = process.argv.slice(2);

function fail(msg) {
  console.error(`new-jurisdiction: ${msg}`);
  console.error('usage: npm run new-jurisdiction -- <state>-<place> "<Display name>" <ST>');
  process.exit(1);
}

if (!id || !name || !state) fail("expected three arguments");
if (!/^[a-z]{2}-[a-z0-9-]+$/.test(id)) fail(`id "${id}" must look like <state>-<place>, lowercase, e.g. va-arlington`);
if (!/^[A-Z]{2}$/.test(state)) fail(`state "${state}" must be a two-letter code, e.g. VA`);

const file = join(root, "src/data/rulesets", `${id}.json`);
const registry = join(root, "src/data/rulesets/index.ts");
if (existsSync(file)) fail(`${file} already exists`);

const today = new Date().toISOString().slice(0, 10);
const ruleset = JSON.parse(readFileSync(join(root, "src/data/ruleset-template.json"), "utf8"));
ruleset.jurisdictionId = id;
ruleset.jurisdictionName = name;
ruleset.state = state;
ruleset.rulesetVersion = `${today.replaceAll("-", ".")}-r1`;
ruleset.ordinance.enactedDate = today;
ruleset.ordinance.effectiveDate = today;
ruleset.ordinance.lastReviewed = today;
ruleset.shortLabel = `${state} draft • ${today.slice(0, 4)}`;

const varName = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
let reg = readFileSync(registry, "utf8");
const importMarker = "// new-jurisdiction: imports";
const entryMarker = "  // new-jurisdiction: entries";
if (!reg.includes(importMarker) || !reg.includes(entryMarker)) fail("markers missing from src/data/rulesets/index.ts");
reg = reg
  .replace(importMarker, `import ${varName} from "./${id}.json";\n${importMarker}`)
  .replace(entryMarker, `  { file: "${id}.json", data: ${varName} },\n${entryMarker}`);

writeFileSync(file, JSON.stringify(ruleset, null, 2) + "\n");
writeFileSync(registry, reg);

console.log(`Created src/data/rulesets/${id}.json and registered it in src/data/rulesets/index.ts.`);
console.log("Next:");
console.log("  1. Replace every placeholder with values from the code, each with its citation.");
console.log("  2. Add zones, presets, traps and questions; list unchecked values under verification.unverified.");
console.log("  3. Paste the file into the schema validator on the site, or run npm run build, which rejects a malformed ruleset.");
