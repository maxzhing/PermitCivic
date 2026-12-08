import type { PrecedentRecord } from "@/types/precedent";

export type ProvenanceTone = "ocr" | "text" | "template" | "verified";

/** Where a ruling record's text came from, in a few words, for the provenance badge. */
export function provenanceLabel(r: PrecedentRecord): { label: string; tone: ProvenanceTone } {
  if (r.status === "template-awaiting-ocr") return { label: "Template · awaiting OCR", tone: "template" };
  const engine = r.ocrMetadata.ocrEngine.split(" (")[0]!;
  const human = r.status === "human-verified";
  const prefix = human ? "Human-verified" : "Machine-extracted";
  if (r.ocrMetadata.ocrEngine.startsWith("text-layer")) return { label: `${prefix} · text layer, no OCR needed`, tone: human ? "verified" : "text" };
  return { label: `${prefix} · ${engine} OCR`, tone: human ? "verified" : "ocr" };
}

/** One-line provenance for print: engine, pages, pre-OCR characters and human review. */
export function provenanceText(r: PrecedentRecord): string {
  const m = r.ocrMetadata;
  return `${provenanceLabel(r).label}; ${m.pageCount} pp; ${m.charCountBeforeOcr.toLocaleString("en-US")} chars before OCR; verified by a person: ${m.verifiedByHuman ? "yes" : "no"}`;
}
