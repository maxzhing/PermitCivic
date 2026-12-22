import {
  STATE_UNIT_LABELS,
  type StateInputs,
  type StateLaw,
  type StateRule,
  type StateWhen,
} from "@/types/stateLaw";
import type { ChecklistStep, DeterministicFlag, RuleStatus, Verdict } from "../types";

/**
 * Statewide check: compares a project with what a state ADU law protects. A pure function of the
 * law file, the inputs and the date. It never says a city allows a project; it says whether the
 * law stops the city from refusing it on the points the law covers.
 */

export interface StateRow {
  ruleId: string;
  rule: string;
  calculated: string;
  limit: string;
  status: RuleStatus;
  /** Outside the protected range: the city may still say yes, but the law does not make it. */
  cityDecides: boolean;
  citation: string;
  sourceUrl?: string;
  fix?: string;
}

export interface StateReport {
  stateId: string;
  stateName: string;
  dataVersion: string;
  code: string;
  inForce: string;
  lastReviewed: string;
  verdict: Verdict;
  plainEnglishSummary: string;
  estimatedTimeline: string;
  rows: StateRow[];
  deterministicFlags: DeterministicFlag[];
  actionChecklist: ChecklistStep[];
  questionsToAskInspector: string[];
  limits: string[];
  inputs: StateInputs;
  placeLabel: string;
  unverified: { path: string; reason: string }[];
  disclaimer: string;
  generatedAt: string;
}

const sqft = (n: number) => `${Math.round(n).toLocaleString("en-US")} sq ft`;
const floorSqft = (n: number) => `${Math.floor(n + 1e-6).toLocaleString("en-US")} sq ft`;
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-US");
const lc = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export function longDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

export function normalizeStateInputs(law: StateLaw, raw: Partial<StateInputs>): StateInputs {
  const n = (v: unknown, max = 10_000_000) => {
    const x = typeof v === "number" ? v : Number(v);
    return Number.isFinite(x) && x > 0 ? Math.min(x, max) : 0;
  };
  const setback = raw.setbackFt === null || raw.setbackFt === undefined || !Number.isFinite(Number(raw.setbackFt)) || Number(raw.setbackFt) < 0 ? null : Math.min(Number(raw.setbackFt), 10_000);
  return {
    stateId: law.id,
    place: law.scope.options.some((o) => o.id === raw.place) ? raw.place! : law.scope.options[0]!.id,
    kind: raw.kind && law.kinds.includes(raw.kind) ? raw.kind : law.kinds[0]!,
    aduSqFt: n(raw.aduSqFt),
    houseSqFt: n(raw.houseSqFt),
    lotSqFt: n(raw.lotSqFt),
    bedrooms: Math.round(n(raw.bedrooms, 20)),
    heightFt: n(raw.heightFt, 500),
    setbackFt: setback,
    adusAlready: Math.round(n(raw.adusAlready, 50)),
    nearTransit: raw.nearTransit === true,
    ownerHome: raw.ownerHome !== false,
    septic: raw.septic === true,
    hoa: raw.hoa === true,
    historic: raw.historic === true,
  };
}

/** Whether a rule applies to these inputs. */
export function holds(w: StateWhen | undefined, i: StateInputs): boolean {
  if (!w) return true;
  return (
    (!w.kinds || w.kinds.includes(i.kind)) &&
    (!w.places || w.places.includes(i.place)) &&
    (w.bedroomsAtMost === undefined || i.bedrooms <= w.bedroomsAtMost) &&
    (w.bedroomsAtLeast === undefined || i.bedrooms >= w.bedroomsAtLeast) &&
    (w.lotUnderSqFt === undefined || (i.lotSqFt > 0 && i.lotSqFt < w.lotUnderSqFt)) &&
    (w.lotAtLeastSqFt === undefined || i.lotSqFt >= w.lotAtLeastSqFt) &&
    (w.unitUnderSqFt === undefined || i.aduSqFt < w.unitUnderSqFt) &&
    (w.unitAtLeastSqFt === undefined || i.aduSqFt >= w.unitAtLeastSqFt) &&
    (w.nearTransit === undefined || w.nearTransit === i.nearTransit) &&
    (w.ownerHome === undefined || w.ownerHome === i.ownerHome) &&
    (w.septic === undefined || w.septic === i.septic) &&
    (w.hoa === undefined || w.hoa === i.hoa) &&
    (w.historic === undefined || w.historic === i.historic)
  );
}

/** The size the law protects, or null when it depends on a house size that was not entered. */
function protectedSize(t: Extract<StateRule["test"], { type: "MAX_SIZE" }>, houseSqFt: number): number | null {
  const parts: number[] = [];
  if (t.sqFt !== undefined) parts.push(t.sqFt);
  if (t.pctOfHouse !== undefined) {
    if (houseSqFt <= 0) return null;
    parts.push((t.pctOfHouse / 100) * houseSqFt);
  }
  return t.pick === "GREATER" ? Math.max(...parts) : Math.min(...parts);
}

function toRow(rule: StateRule, i: StateInputs): StateRow {
  const base = { ruleId: rule.id, rule: rule.rule, citation: rule.citation, sourceUrl: rule.sourceUrl };
  const t = rule.test;
  const row = (calculated: string, ok: boolean | null, limit: string, fix?: string): StateRow => ({
    ...base,
    calculated,
    limit,
    status: ok === null ? "WARNING" : ok ? "PASS" : "WARNING",
    cityDecides: ok === false,
    fix: ok === false ? fix : undefined,
  });
  if (!t) {
    const s = rule.status ?? "PASS";
    return { ...base, calculated: "", limit: rule.says, status: s === "CITY" ? "WARNING" : s, cityDecides: s === "CITY" };
  }
  switch (t.type) {
    case "MAX_SIZE": {
      const max = protectedSize(t, i.houseSqFt);
      if (max === null || i.aduSqFt <= 0) return row("Enter the unit and house sizes", null, rule.says);
      return row(`${sqft(i.aduSqFt)}; protected up to ${floorSqft(max)}`, i.aduSqFt <= max + 0.5, rule.says, `Shrink the unit to ${floorSqft(max)} to stay protected.`);
    }
    case "MIN_SIZE":
      return i.aduSqFt <= 0 ? row("Enter the unit size", null, rule.says) : row(sqft(i.aduSqFt), i.aduSqFt >= t.sqFt, rule.says, `Make the unit at least ${sqft(t.sqFt)}.`);
    case "MAX_HEIGHT":
      return i.heightFt <= 0
        ? row("Enter the height to compare", null, rule.says)
        : row(`${num(i.heightFt)} ft; protected up to ${num(t.ft)} ft`, i.heightFt <= t.ft, rule.says, `Lower it to ${num(t.ft)} ft to stay protected.`);
    case "MIN_SETBACK":
      return i.setbackFt === null
        ? row("Enter the distance to compare", null, rule.says)
        : row(`${num(i.setbackFt)} ft from the nearest line; protected from ${num(t.ft)} ft`, i.setbackFt >= t.ft, rule.says, `Move it ${num(t.ft)} ft from the line to stay protected.`);
    case "MIN_LOT":
      return i.lotSqFt <= 0 ? row("Enter the lot size", null, rule.says) : row(`${sqft(i.lotSqFt)} lot; protected from ${sqft(t.sqFt)}`, i.lotSqFt >= t.sqFt, rule.says);
    case "MAX_UNITS":
      return row(`${i.adusAlready + 1} with this one; ${t.count} protected`, i.adusAlready + 1 <= t.count, rule.says);
    case "OWNER_HOME":
      return row(i.ownerHome ? "An owner lives there" : "No owner lives there", i.ownerHome, rule.says, "Live in one of the two homes to stay protected.");
  }
}

export function runStateCheck(law: StateLaw, raw: Partial<StateInputs>, now = new Date()): StateReport {
  const i = normalizeStateInputs(law, raw);
  const place = law.scope.options.find((o) => o.id === i.place)!;
  const defaultSource = law.sources[0]?.url;
  const covered = place.covered;
  const future = now.toISOString().slice(0, 10) < law.law.inForce;

  const rows: StateRow[] = [
    {
      ruleId: "WHERE-01",
      rule: "Does the law reach this lot",
      calculated: place.label,
      limit: place.note ?? (covered === "YES" ? "Covered by the law." : covered === "NO" ? "Not covered by the law." : "Ask the planning office."),
      status: covered === "YES" ? "PASS" : covered === "NO" ? "BLOCKER" : "ASK",
      cityDecides: false,
      citation: law.scope.citation,
      sourceUrl: law.scope.sourceUrl ?? defaultSource,
    },
  ];
  if (covered !== "NO") for (const r of law.rules) if (holds(r.when, i)) rows.push({ ...toRow(r, i), sourceUrl: r.sourceUrl ?? defaultSource });

  const outside = rows.filter((r) => r.cityDecides);
  const missing = i.aduSqFt <= 0 || (i.houseSqFt <= 0 && law.rules.some((r) => r.test?.type === "MAX_SIZE" && r.test.pctOfHouse !== undefined && holds(r.when, i)));
  const verdict: Verdict =
    covered === "NO" ? "NOT COVERED" : missing || covered === "ASK" ? "INSUFFICIENT INFO" : outside.length ? "YOUR CITY DECIDES" : future ? "NOT IN EFFECT YET" : "PROTECTED BY STATE LAW";

  const unit = `${i.aduSqFt > 0 ? `${sqft(i.aduSqFt)} ` : ""}${lc(STATE_UNIT_LABELS[i.kind])}`;
  const starts = `The law starts on ${longDate(law.law.inForce)}.`;
  let summary: string;
  if (covered === "NO") summary = `${law.name}'s ADU law does not cover this location, so the local zoning code decides on its own.`;
  else if (missing) summary = "Enter the unit and house sizes to compare the plan with the law.";
  else if (covered === "ASK")
    summary = `First find out whether the law covers your lot. If it does, ${outside.length ? `it would not protect ${outside.map((r) => lc(r.rule)).join(", ")} as planned` : `this ${unit} is inside what it protects`}.`;
  else if (outside.length)
    summary = `${law.name} law does not protect this plan on ${outside.map((r) => lc(r.rule)).join(", ")}. The city or county may still allow it, but it does not have to.${future ? ` ${starts}` : ""}`;
  else if (future) summary = `${starts} From then on, a covered city or county cannot refuse this ${unit} on the points below. Until then, local rules decide.`;
  else summary = `${law.name} law stops a covered city or county from refusing this ${unit} on the points below. Local rules can still set design, utility and safety conditions.`;

  const steps: Omit<ChecklistStep, "stepNumber">[] = [
    {
      action: "Ask for your zone and the local ADU rules",
      agency: "Planning",
      requiredFormOrDoc: "Your address or parcel number",
      estimatedFee: "Usually free",
      proTip: `Local rules can be more generous than state law. If a rule is stricter, ask how it fits ${law.law.code}.`,
    },
    ...(i.hoa
      ? [{ action: "Read your HOA rules and deed", agency: "HOA", requiredFormOrDoc: "Recorded covenants", estimatedFee: "Varies", proTip: "State laws treat HOA bans differently. See the HOA line above if there is one." }]
      : []),
    ...(i.septic
      ? [{ action: "Ask whether your septic system can carry a second home", agency: "Health", requiredFormOrDoc: "Septic permit or as-built drawing", estimatedFee: "Set locally", proTip: "Do this before paying for design. Capacity can stop a project that zoning allows." }]
      : []),
    { action: "Draw the unit on a plat or survey", agency: "Designer", requiredFormOrDoc: "Site plan with distances to every lot line", estimatedFee: "Quote", proTip: "Show height, floor area and parking on the same sheet." },
    { action: "Apply for the building permit", agency: "Building", requiredFormOrDoc: "Permit drawings", estimatedFee: "Set locally", proTip: law.timeline },
  ];

  return {
    stateId: law.id,
    stateName: law.name,
    dataVersion: law.dataVersion,
    code: law.law.code,
    inForce: law.law.inForce,
    lastReviewed: law.law.lastReviewed,
    verdict,
    plainEnglishSummary: summary,
    estimatedTimeline: law.timeline,
    rows,
    deterministicFlags: rows.map((r) => ({
      ruleId: r.ruleId,
      status: r.status,
      label: `${r.rule}: ${r.calculated ? `${r.calculated}. ` : ""}${r.limit}`,
      detail: `${r.calculated ? `${r.calculated}. ` : ""}${r.limit}`,
      citation: r.citation,
      sourceUrl: r.sourceUrl,
      fix: r.fix,
    })),
    actionChecklist: steps.map((s, n) => ({ stepNumber: n + 1, ...s })),
    questionsToAskInspector: [...law.questions, "Which local ADU rules go further than state law?", "Is the lot in a historic district, flood zone or other special area?"],
    limits: [
      "Your city's or county's own zoning numbers",
      "Building code, fire access and utility capacity",
      "Historic districts, flood zones and other special areas",
      "Easements, covenants and lot lines on your plat",
      "Actual design and construction cost",
    ],
    inputs: i,
    placeLabel: place.label,
    unverified: law.unverified.map((reason) => ({ path: law.name, reason })),
    disclaimer: `This check covers ${law.name}'s state law only. It is not legal advice, and it does not replace the local zoning code or a permit decision.`,
    generatedAt: now.toISOString(),
  };
}
