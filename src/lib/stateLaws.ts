import { STATE_LAW_FILES } from "@/data/states";
import { STATE_LAW_SCHEMA_VERSION, STATE_UNIT_KINDS, type StateLaw } from "@/types/stateLaw";

/** The bundled state laws. Each file is checked when this module loads, so a bad one fails the build. */
function load(raw: unknown, file: string): StateLaw {
  const s = raw as StateLaw;
  const fail = (why: string): never => {
    throw new Error(`src/data/states/${file}: ${why}`);
  };
  if (s.schemaVersion !== STATE_LAW_SCHEMA_VERSION) fail(`schemaVersion must be ${STATE_LAW_SCHEMA_VERSION}`);
  if (`${s.id}.json` !== file) fail("id must match the file name");
  for (const d of [s.law.inForce, s.law.lastReviewed]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(`bad date ${d}`);
  if (!s.sources.length || s.sources.some((x) => !/^https:\/\//.test(x.url))) fail("needs https sources");
  if (!s.kinds.length || s.kinds.some((k) => !STATE_UNIT_KINDS.includes(k))) fail("unknown unit kind");
  const places = new Set(s.scope.options.map((o) => o.id));
  if (!places.size) fail("no locations");
  for (const r of s.rules) {
    if (!r.says || !r.citation) fail(`${r.id} needs text and a citation`);
    for (const p of r.when?.places ?? []) if (!places.has(p)) fail(`${r.id} names unknown location ${p}`);
    if (r.test?.type === "MAX_SIZE" && r.test.sqFt === undefined && r.test.pctOfHouse === undefined) fail(`${r.id} has an empty size test`);
  }
  for (const p of s.presets) {
    if (p.inputs.place && !places.has(p.inputs.place)) fail(`preset "${p.label}" names unknown location ${p.inputs.place}`);
    if (p.inputs.kind && !s.kinds.includes(p.inputs.kind)) fail(`preset "${p.label}" uses a kind the file does not offer`);
  }
  return s;
}

export const STATE_LAWS: Record<string, StateLaw> = Object.fromEntries(STATE_LAW_FILES.map(({ file, data }) => [file.replace(/\.json$/, ""), load(data, file)]));
export const STATE_IDS: readonly string[] = Object.keys(STATE_LAWS);
