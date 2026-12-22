import { ADU_TYPE_LABELS, MUNICIPALITY_LABELS, ZONES, type AduType, type Municipality, type ZoneId } from "./types";

/** Everything the workbench form describes, apart from the free-text goal and the document. */
export interface Scenario {
  municipality: Municipality;
  zone: ZoneId;
  aduType: AduType;
  /** 0 = left blank. */
  sqft: number;
  primarySqFt: number;
  lotSqFt: number;
  nearTransit: boolean;
  sprinklersPlanned: boolean;
  existingAdus: number;
  affordable: boolean;
  /** Detached ADU or garage height in ft; 0 = left blank. */
  heightFt?: number;
  /** Longest wall along a side or rear lot line, in ft; 0 = left blank. */
  wallFt?: number;
  houseSprinklered?: boolean;
  garagePre2012?: boolean;
}

/** A scenario handed to the workbench from elsewhere on the page (precedents archive). */
export interface ScenarioRequest {
  scenario: Scenario;
  docId: string;
  goal: string;
}

// URL keys, in the order they are written: ?jurisdiction=unincorporated&zone=R-60&aduType=detached&sqft=750…
export const URL_KEYS = [
  "jurisdiction",
  "zone",
  "aduType",
  "sqft",
  "houseSqft",
  "lotSqft",
  "nearTransit",
  "sprinklers",
  "ownedAdus",
  "affordable",
  "heightFt",
  "wallFt",
  "houseSprinklered",
  "garagePre2012",
] as const;

const slug = (v: string) => v.toLowerCase().replace(/_/g, "-");
const MUNICIPALITIES = Object.keys(MUNICIPALITY_LABELS) as Municipality[];
const ADU_TYPES = Object.keys(ADU_TYPE_LABELS) as AduType[];
const MAX_AREA = 10_000_000;

function parseEnum<T extends string>(raw: string | null, values: readonly T[]): T | undefined {
  if (!raw) return undefined;
  const want = slug(raw.trim());
  return values.find((v) => slug(v) === want);
}

function parseCount(raw: string | null, max: number): number | undefined {
  if (raw === null || raw.trim() === "") return raw === null ? undefined : 0;
  const n = Number(raw.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : undefined;
}

function parseBool(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const v = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(v)) return true;
  if (["0", "false", "no", "off"].includes(v)) return false;
  return undefined;
}

/** Reads the scenario keys from a query string. Unknown or invalid values are ignored. */
export function scenarioFromSearch(search: string | URLSearchParams): Partial<Scenario> {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  const out: Partial<Scenario> = {};
  const set = <K extends keyof Scenario>(k: K, v: Scenario[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set("municipality", parseEnum(q.get("jurisdiction"), MUNICIPALITIES));
  set("zone", parseEnum(q.get("zone"), ZONES));
  set("aduType", parseEnum(q.get("aduType"), ADU_TYPES));
  set("sqft", parseCount(q.get("sqft"), MAX_AREA));
  set("primarySqFt", parseCount(q.get("houseSqft"), MAX_AREA));
  set("lotSqFt", parseCount(q.get("lotSqft"), MAX_AREA));
  set("nearTransit", parseBool(q.get("nearTransit")));
  set("sprinklersPlanned", parseBool(q.get("sprinklers")));
  set("existingAdus", parseCount(q.get("ownedAdus"), 50));
  set("affordable", parseBool(q.get("affordable")));
  set("heightFt", parseCount(q.get("heightFt"), 200));
  set("wallFt", parseCount(q.get("wallFt"), 500));
  set("houseSprinklered", parseBool(q.get("houseSprinklered")));
  set("garagePre2012", parseBool(q.get("garagePre2012")));
  return out;
}

/** Writes all scenario keys into `q`, leaving any other parameters as they are. */
export function writeScenario(q: URLSearchParams, s: Scenario): URLSearchParams {
  const values: Record<(typeof URL_KEYS)[number], string> = {
    jurisdiction: slug(s.municipality),
    zone: s.zone,
    aduType: slug(s.aduType),
    sqft: String(s.sqft),
    houseSqft: String(s.primarySqFt),
    lotSqft: String(s.lotSqFt),
    nearTransit: s.nearTransit ? "1" : "0",
    sprinklers: s.sprinklersPlanned ? "1" : "0",
    ownedAdus: String(s.existingAdus),
    affordable: s.affordable ? "1" : "0",
    heightFt: String(s.heightFt ?? 0),
    wallFt: String(s.wallFt ?? 0),
    houseSprinklered: s.houseSprinklered ? "1" : "0",
    garagePre2012: s.garagePre2012 ? "1" : "0",
  };
  for (const k of URL_KEYS) q.set(k, values[k]);
  return q;
}

/** A link that reopens the workbench with this scenario. */
export function shareUrlFor(s: Scenario, base: string): string {
  const url = new URL(base);
  url.search = writeScenario(new URLSearchParams(), s).toString();
  url.hash = "modes";
  return url.toString();
}
