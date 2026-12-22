import type { PlaceOption } from "./places";
import { BENCHMARK_JURISDICTION, JURISDICTION_IDS, rulesetFor, shortLabelOf } from "./rulesets";
import { STATE_IDS, STATE_LAWS } from "./stateLaws";

/** Every place the site can check, local rulebooks first, then state laws by name. */
export const PLACES: PlaceOption[] = [
  ...JURISDICTION_IDS.map((id): PlaceOption => {
    const r = rulesetFor(id);
    return {
      id,
      kind: "LOCAL",
      label: r.jurisdictionName.replace(/, Maryland$/, ", MD"),
      state: r.state,
      shortLabel: shortLabelOf(r),
      aliases: r.coversPlaces ?? [],
      dataUrl: id === BENCHMARK_JURISDICTION ? "/data/moco-adu-rules.json" : `/data/rulesets/${id}.json`,
    };
  }),
  ...STATE_IDS.map((id) => STATE_LAWS[id]!)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(
      (s): PlaceOption => ({
        id: `state-${s.id}`,
        kind: "STATE",
        label: s.name,
        state: s.id.toUpperCase(),
        shortLabel: `${s.law.code.split(/[;(]/)[0]!.trim()}`,
        aliases: s.cities,
        ...(s.law.inForce > s.law.lastReviewed ? { startsOn: s.law.inForce } : {}),
        dataUrl: `/data/states/${s.id}.json`,
      }),
    ),
];
