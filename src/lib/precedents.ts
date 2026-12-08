import precedentsJson from "@/data/precedents/md-montgomery-county.json";
import {
  BOTTLENECK_TAGS,
  CASE_TYPES,
  PRECEDENT_OUTCOMES,
  PRECEDENT_STATUSES,
  type BottleneckTag,
  type PrecedentFile,
  type PrecedentRecord,
} from "@/types/precedent";
import type { Scenario } from "./scenario";
import { ADU_TYPE_LABELS, MUNICIPALITY_LABELS, ZONES, type AduType, type Municipality, type ZoneId } from "./types";

// JSON imports widen string literals, so the enumerated fields are checked here. A bad value
// fails `npm run build` (the home page imports this module during static generation).
const raw = precedentsJson as unknown as PrecedentFile;
const FILE_NAME = "src/data/precedents/md-montgomery-county.json";

function oneOf<T extends string>(value: string, allowed: readonly T[], where: string): T {
  if (!(allowed as readonly string[]).includes(value)) throw new Error(`${FILE_NAME}: invalid ${where} "${value}"`);
  return value as T;
}

const SAMPLE_DOC_IDS = ["zta-26-06", "dhca-class3", "scanned-variance"];
const municipalities = Object.keys(MUNICIPALITY_LABELS) as Municipality[];
const aduTypes = Object.keys(ADU_TYPE_LABELS) as AduType[];

function check(r: PrecedentRecord): PrecedentRecord {
  oneOf(r.outcome, PRECEDENT_OUTCOMES, `${r.id} outcome`);
  oneOf(r.status, PRECEDENT_STATUSES, `${r.id} status`);
  oneOf(r.caseType, CASE_TYPES, `${r.id} caseType`);
  r.bottleneckTags.forEach((t) => oneOf(t, BOTTLENECK_TAGS, `${r.id} bottleneckTag`));
  const template = r.status === "template-awaiting-ocr";
  if (template !== Boolean(r.illustrative)) throw new Error(`${FILE_NAME}: ${r.id} illustrative block must be present exactly on templates`);
  if (!template && (!r.verbatimHolding || !r.sourceUrl)) throw new Error(`${FILE_NAME}: ${r.id} needs a verbatim holding and a source URL`);
  if (r.ocrMetadata.verifiedByHuman !== (r.status === "human-verified")) throw new Error(`${FILE_NAME}: ${r.id} verifiedByHuman disagrees with status`);
  if (template !== /^SAMPLE-\d{2}$/.test(r.caseNumber)) throw new Error(`${FILE_NAME}: ${r.id} SAMPLE- case numbers are for templates only`);
  if (template && r.decisionDate) throw new Error(`${FILE_NAME}: ${r.id} a template has no decision date`);
  if (r.illustrative) {
    const s = r.illustrative.scenario;
    oneOf(s.municipality, municipalities, `${r.id} scenario.municipality`);
    oneOf(s.zone, ZONES, `${r.id} scenario.zone`);
    oneOf(s.aduType, aduTypes, `${r.id} scenario.aduType`);
    oneOf(r.illustrative.docId, SAMPLE_DOC_IDS, `${r.id} docId`);
  }
  return r;
}

export const PRECEDENT_FILE: PrecedentFile = { ...raw, records: raw.records.map(check) };
export const PRECEDENT_RECORDS: PrecedentRecord[] = PRECEDENT_FILE.records;

/** The workbench scenario a template illustrates, typed for loadScenario(). */
export function templateScenario(r: PrecedentRecord): { scenario: Scenario; docId: string; goal: string } | null {
  const i = r.illustrative;
  if (!i) return null;
  return {
    scenario: { ...i.scenario, municipality: i.scenario.municipality as Municipality, zone: i.scenario.zone as ZoneId, aduType: i.scenario.aduType as AduType },
    docId: i.docId,
    goal: i.goal,
  };
}

/** Rule IDs that a ruling's bottleneck tags speak to. */
const TAGS_FOR_RULE: Record<string, BottleneckTag[]> = {
  "SB-01": ["Setback"],
  "SB-02": ["Setback"],
  "COV-01": ["Lot Coverage"],
  "WELL-SEPTIC-01": ["Septic", "Well"],
  "HT-01": ["Height"],
  "ACC-01": ["Lot Coverage", "Setback"],
  "LIC-01": ["Licensing"],
  "LOT-01": ["Lot Coverage", "Setback"],
};

export interface PrecedentMatch {
  record: PrecedentRecord;
  ruleId: string;
  sameZone: boolean;
}

/**
 * Rulings relevant to the rules a run flagged, for the audit sheet. Real records only; one per
 * flagged rule, preferring the same zone, then a ruling that mentions accessory dwellings, then
 * the most recent. Templates are never offered as precedent.
 */
export function matchPrecedents(flags: { ruleId: string; status: string }[], zone: string, jurisdictionId: string, limit = 3): PrecedentMatch[] {
  const out: PrecedentMatch[] = [];
  const used = new Set<string>();
  for (const f of flags) {
    if (f.status === "PASS") continue;
    const tags = TAGS_FOR_RULE[f.ruleId];
    if (!tags) continue;
    const candidates = PRECEDENT_RECORDS.filter(
      (r) => r.jurisdictionId === jurisdictionId && r.status !== "template-awaiting-ocr" && !used.has(r.id) && r.bottleneckTags.some((t) => tags.includes(t)),
    ).sort(
      (a, b) =>
        Number(b.zone === zone) - Number(a.zone === zone) ||
        Number(b.mentionsAdu) - Number(a.mentionsAdu) ||
        (b.decisionDate ?? "").localeCompare(a.decisionDate ?? ""),
    );
    const pick = candidates[0];
    if (pick) {
      used.add(pick.id);
      out.push({ record: pick, ruleId: f.ruleId, sameZone: pick.zone === zone });
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** OCR pipeline figures for the telemetry strip, computed from the records. */
export function ocrTelemetry() {
  const real = PRECEDENT_RECORDS.filter((r) => r.status !== "template-awaiting-ocr");
  const gate = PRECEDENT_FILE.pipeline.ocrGateChars;
  const scanned = real.filter((r) => r.ocrMetadata.charCountBeforeOcr < gate);
  return {
    rulings: real.length,
    humanVerified: real.filter((r) => r.status === "human-verified").length,
    templates: PRECEDENT_RECORDS.length - real.length,
    pagesProcessed: real.reduce((n, r) => n + r.ocrMetadata.pageCount, 0),
    scannedPagesOcrd: scanned.reduce((n, r) => n + r.ocrMetadata.pageCount, 0),
    belowGate: scanned.length,
    aboveGate: real.length - scanned.length,
    gateChars: gate,
    rejected: PRECEDENT_FILE.pipeline.documentsRejected,
    engines: Array.from(new Set(real.map((r) => r.ocrMetadata.ocrEngine))),
  };
}
