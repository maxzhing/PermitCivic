import precedentsJson from "@data/moco-variance-precedents.json";
import type { Scenario } from "./scenario";
import { ADU_TYPE_LABELS, MUNICIPALITY_LABELS, ZONES, type AduType, type Municipality, type ZoneId } from "./types";

export const OUTCOMES = ["APPROVED", "APPROVED_WITH_CONDITIONS", "DENIED", "DISMISSED"] as const;
export const CATEGORIES = ["setback", "septic-lot", "jurisdiction", "historic", "height"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type Category = (typeof CATEGORIES)[number];

export interface Precedent {
  id: string;
  title: string;
  jurisdiction: Municipality;
  zone: ZoneId;
  outcome: Outcome;
  categories: Category[];
  relatedRuleIds: string[];
  bottleneck: string;
  ruling: string;
  takeaway: string;
  citation: string;
  scenario: Scenario;
  docId: string;
  goal: string;
}

// JSON imports widen string literals, so the file is checked loosely by `satisfies` and the
// enumerated fields are validated below. A bad value fails `npm run build` (static generation).
interface PrecedentsFile {
  datasetVersion: string;
  title: string;
  provenance: string;
  disclaimer: string;
  varianceStandard: { citation: string; summary: string };
  cases: Array<
    Omit<Precedent, "jurisdiction" | "zone" | "outcome" | "categories" | "scenario"> & {
      jurisdiction: string;
      zone: string;
      outcome: string;
      categories: string[];
      scenario: Omit<Scenario, "municipality" | "zone" | "aduType"> & { municipality: string; zone: string; aduType: string };
    }
  >;
}

const file: PrecedentsFile = precedentsJson satisfies PrecedentsFile;
const SAMPLE_DOC_IDS = ["zta-26-06", "dhca-class3", "scanned-variance"];

function oneOf<T extends string>(value: string, allowed: readonly T[], where: string): T {
  if (!(allowed as readonly string[]).includes(value)) throw new Error(`moco-variance-precedents.json: invalid ${where} "${value}"`);
  return value as T;
}

export const PRECEDENTS_META = {
  datasetVersion: file.datasetVersion,
  title: file.title,
  provenance: file.provenance,
  disclaimer: file.disclaimer,
  varianceStandard: file.varianceStandard,
};

export const PRECEDENTS: Precedent[] = file.cases.map((c) => {
  const municipalities = Object.keys(MUNICIPALITY_LABELS) as Municipality[];
  const aduTypes = Object.keys(ADU_TYPE_LABELS) as AduType[];
  oneOf(c.docId, SAMPLE_DOC_IDS, `${c.id} docId`);
  return {
    ...c,
    jurisdiction: oneOf(c.jurisdiction, municipalities, `${c.id} jurisdiction`),
    zone: oneOf(c.zone, ZONES, `${c.id} zone`),
    outcome: oneOf(c.outcome, OUTCOMES, `${c.id} outcome`),
    categories: c.categories.map((k) => oneOf(k, CATEGORIES, `${c.id} category`)),
    scenario: {
      ...c.scenario,
      municipality: oneOf(c.scenario.municipality, municipalities, `${c.id} scenario.municipality`),
      zone: oneOf(c.scenario.zone, ZONES, `${c.id} scenario.zone`),
      aduType: oneOf(c.scenario.aduType, aduTypes, `${c.id} scenario.aduType`),
    },
  };
});

/** The raw file, for the static /data endpoint. */
export const PRECEDENTS_FILE = file;
