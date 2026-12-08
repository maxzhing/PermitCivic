/**
 * Board ruling records, as written by scripts/ingest_ocr_rulings.py (the pydantic model there is
 * the producer-side twin of these types; keep them in step).
 */

export const PRECEDENT_OUTCOMES = ["Approved", "Approved with Conditions", "Denied", "Dismissed"] as const;
export const BOTTLENECK_TAGS = ["Setback", "Lot Coverage", "Septic", "Well", "Height", "Licensing"] as const;
export const PRECEDENT_STATUSES = ["machine-extracted", "human-verified", "template-awaiting-ocr"] as const;
export const CASE_TYPES = ["Variance", "Administrative Appeal", "Illustrative"] as const;

export type PrecedentOutcome = (typeof PRECEDENT_OUTCOMES)[number];
export type BottleneckTag = (typeof BOTTLENECK_TAGS)[number];
/**
 * machine-extracted: read from the Board's PDF by the OCR pipeline, not yet checked by a person.
 * human-verified: a person compared the record with the PDF.
 * template-awaiting-ocr: an illustrative composite from the starter sample, not a Board case.
 */
export type PrecedentStatus = (typeof PRECEDENT_STATUSES)[number];
export type CaseType = (typeof CASE_TYPES)[number];

export interface OcrMetadata {
  sourcePdfName: string | null;
  pageCount: number;
  /** Non-whitespace characters in the PDF's text layer before OCR (under 100 means scanned). */
  charCountBeforeOcr: number;
  /** "tesseract 5.3.4 …", "marker", or "text-layer (pdftotext …)" when no OCR was needed. */
  ocrEngine: string;
  verifiedByHuman: boolean;
}

/** Only on template-awaiting-ocr records: the composite scenario the starter entry illustrates. */
export interface IllustrativeBlock {
  title: string;
  municipality: string;
  categories: string[];
  ruling: string;
  takeaway: string;
  relatedRuleIds: string[];
  scenario: {
    municipality: string;
    zone: string;
    aduType: string;
    sqft: number;
    primarySqFt: number;
    lotSqFt: number;
    nearTransit: boolean;
    sprinklersPlanned: boolean;
    existingAdus: number;
    affordable: boolean;
  };
  docId: string;
  goal: string;
}

export interface PrecedentRecord {
  id: string;
  caseNumber: string;
  caseType: CaseType;
  /** ISO date the opinion or resolution took effect; null for templates. */
  decisionDate: string | null;
  jurisdictionId: string;
  zone: string | null;
  outcome: PrecedentOutcome;
  bottleneckTags: BottleneckTag[];
  mentionsAdu: boolean;
  /** The opinion's opening description of the request, petitioner names and addresses removed. */
  summary: string;
  /** The ruling's dispositive passage, verbatim from the OCR text. null for templates. */
  verbatimHolding: string | null;
  citations: string[];
  status: PrecedentStatus;
  sourceUrl: string | null;
  ocrMetadata: OcrMetadata;
  illustrative?: IllustrativeBlock | null;
}

export interface PrecedentFile {
  schemaVersion: string;
  jurisdictionId: string;
  title: string;
  source: { label: string; url: string };
  disclaimer: string;
  varianceStandard: { citation: string; summary: string };
  generatedAt: string;
  pipeline: { script: string; documentsParsed: number; documentsRejected: number; ocrGateChars: number };
  records: PrecedentRecord[];
}
