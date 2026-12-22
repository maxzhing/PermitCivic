import type { SourceLink } from "./ruleset";

/**
 * A statewide ADU law. State laws do not zone a lot: they limit what a city or county may refuse
 * or demand. So a state file lists what the law protects, each line cited, and the engine
 * (src/lib/engine/stateLaw.ts) says which parts of a project fall inside that protection.
 *
 * One JSON file per state under src/data/states/<id>.json.
 */
export const STATE_LAW_SCHEMA_VERSION = "1.0.0";

export type StateUnitKind = "DETACHED" | "ADDITION" | "INSIDE" | "CONVERSION";
export const STATE_UNIT_KINDS: readonly StateUnitKind[] = ["DETACHED", "ADDITION", "INSIDE", "CONVERSION"];
export const STATE_UNIT_LABELS: Record<StateUnitKind, string> = {
  DETACHED: "Backyard cottage",
  ADDITION: "Addition to the house",
  INSIDE: "Inside the house",
  CONVERSION: "Garage or outbuilding",
};

/** Project facts a line depends on. Every fact that is listed must hold. */
export interface StateWhen {
  kinds?: StateUnitKind[];
  /** Ids from scope.options. */
  places?: string[];
  bedroomsAtMost?: number;
  bedroomsAtLeast?: number;
  lotUnderSqFt?: number;
  lotAtLeastSqFt?: number;
  unitUnderSqFt?: number;
  unitAtLeastSqFt?: number;
  nearTransit?: boolean;
  ownerHome?: boolean;
  septic?: boolean;
  hoa?: boolean;
  historic?: boolean;
}

/** A number the project is compared with. Outside it, the law no longer binds the city. */
export type StateTest =
  | { type: "MAX_SIZE"; sqFt?: number; pctOfHouse?: number; pick?: "LESSER" | "GREATER" }
  | { type: "MIN_SIZE"; sqFt: number }
  | { type: "MAX_HEIGHT"; ft: number }
  | { type: "MIN_SETBACK"; ft: number }
  | { type: "MIN_LOT"; sqFt: number }
  | { type: "MAX_UNITS"; count: number }
  | { type: "OWNER_HOME" };

export interface StateRule {
  id: string;
  /** A few words, e.g. "Parking". */
  rule: string;
  /** What the law says, in one or two plain sentences. */
  says: string;
  citation: string;
  sourceUrl?: string;
  when?: StateWhen;
  test?: StateTest;
  /** For lines without a test. PASS: a protection. WARNING: something to prepare for. CITY: the law leaves it to the city. ASK: look it up. */
  status?: "PASS" | "WARNING" | "CITY" | "ASK";
}

export interface StateLaw {
  schemaVersion: string;
  /** Two-letter postal code in lower case; also the file name. */
  id: string;
  name: string;
  /** Version of this file. */
  dataVersion: string;
  law: {
    /** Short citation, e.g. "RCW 36.70A.680–.681". */
    code: string;
    /** ISO date the protections apply from. */
    inForce: string;
    /** ISO date this file was last compared with the text. */
    lastReviewed: string;
    /** What was read: the statute, a regulation, the enacted bill, or the state's own handbook. */
    readFrom: string;
  };
  sources: SourceLink[];
  /** Who has to follow the law. */
  scope: {
    question: string;
    options: { id: string; label: string; covered: "YES" | "NO" | "ASK"; note?: string }[];
    citation: string;
    sourceUrl?: string;
  };
  /** Kinds of unit the check offers. */
  kinds: StateUnitKind[];
  rules: StateRule[];
  /** Review clock, or what to ask when the law sets none. */
  timeline: string;
  questions: string[];
  /** Larger cities and towns, so a search for one finds this state. Not a claim that each is covered. */
  cities: string[];
  unverified: string[];
  presets: { label: string; inputs: Partial<StateInputs> }[];
}

export interface StateInputs {
  stateId: string;
  place: string;
  kind: StateUnitKind;
  aduSqFt: number;
  houseSqFt: number;
  lotSqFt: number;
  /** 0 is a studio. */
  bedrooms: number;
  heightFt: number;
  /** Distance from the unit to the nearest side or rear lot line; null when not entered. */
  setbackFt: number | null;
  adusAlready: number;
  nearTransit: boolean;
  ownerHome: boolean;
  septic: boolean;
  hoa: boolean;
  historic: boolean;
}
