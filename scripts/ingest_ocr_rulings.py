#!/usr/bin/env python3
"""Ingest OCR'd Board of Appeals rulings into src/data/precedents/<jurisdiction>.json.

Reads the output of a local OCR run (Marker / Surya, Tesseract, or a plain text layer), pulls
the structured fields out of each ruling, validates every record, removes duplicates and writes
the precedents file the web app loads. See README_OCR.md for the full pipeline.

Input layout (any mix of these, under --input, default ./ocr_output):

    ocr_output/<stem>/<stem>.md            Marker output (with <stem>_meta.json beside it)
    ocr_output/<stem>/<stem>.md            Tesseract or pdftotext output saved as markdown/text
    ocr_output/<stem>.md | <stem>.txt      flat files
    ocr_output/**/<stem>.provenance.json   optional sidecar, see PROVENANCE_KEYS

The sidecar, when present, states how the text was produced. Without one, the engine is taken
from the files (a Marker _meta.json means Marker) and page and character counts are measured
from the source PDF in --pdf-dir with pdfinfo / pdftotext when those are installed.

Extraction is deterministic (regular expressions over the ruling text):
  case_number   "Case No. A-6963"
  zone          "... in the R-60 Zone"
  outcome       "Decision of the Board: Variance GRANTED." / DENIED / DISMISSED,
                plus "subject to the following conditions" for Approved with Conditions
  citations     every § 59.x / Section 59.x reference
  holding       the "Accordingly, the requested variance ... is granted/denied" paragraph,
                else the opening paragraph of CONCLUSIONS OF LAW (or OPINION OF THE BOARD)
  decisionDate  "(Effective Date of Opinion: May 6, 2026)" or of a Resolution

Every machine-extracted record is written with verifiedByHuman = false and status
"machine-extracted". A person who checks a record against the PDF sets verifiedByHuman = true and
status "human-verified"; later runs never overwrite a human-verified record.

Usage:
    python3 scripts/ingest_ocr_rulings.py \
        --input ./ocr_output --pdf-dir ./boa_pdfs \
        --output src/data/precedents/md-montgomery-county.json

Requires Python 3.10+ and pydantic 2 (pip install "pydantic>=2").
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Literal, Optional

try:
    from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator
except ImportError:  # pragma: no cover - dependency message
    sys.exit("pydantic 2 is required: pip install 'pydantic>=2'")

SCHEMA_VERSION = "1.0.0"
LOCAL_OCR_THRESHOLD = 100  # same gate as the web app: fewer selectable characters means scanned
PROVENANCE_KEYS = ("sourcePdfName", "sourceUrl", "pageCount", "charCountBeforeOcr", "ocrEngine")

Outcome = Literal["Approved", "Approved with Conditions", "Denied", "Dismissed"]
Tag = Literal["Setback", "Lot Coverage", "Septic", "Well", "Height", "Licensing"]
Status = Literal["machine-extracted", "human-verified", "template-awaiting-ocr"]

# --------------------------------------------------------------------------- schema


class OcrMetadata(BaseModel):
    sourcePdfName: Optional[str]
    pageCount: int = Field(ge=0)
    charCountBeforeOcr: int = Field(ge=0)
    ocrEngine: str = Field(min_length=1)
    verifiedByHuman: bool


class PrecedentRecord(BaseModel):
    id: str
    caseNumber: str
    caseType: Literal["Variance", "Administrative Appeal", "Illustrative"]
    decisionDate: Optional[str]
    jurisdictionId: str
    zone: Optional[str]
    outcome: Outcome
    bottleneckTags: list[Tag]
    mentionsAdu: bool
    summary: str = Field(min_length=20)
    # The ruling's own words. None only for illustrative templates, which have no ruling to quote.
    verbatimHolding: Optional[str] = Field(default=None, min_length=20)
    citations: list[str]
    status: Status
    sourceUrl: Optional[str] = None
    ocrMetadata: OcrMetadata
    # Template-only: the composite scenario a starter entry illustrates (title, ruling paraphrase,
    # takeaway, related rule IDs and a workbench scenario). Never present on a real record.
    illustrative: Optional[dict] = None

    @model_validator(mode="after")
    def template_rules(self) -> "PrecedentRecord":
        is_template = self.status == "template-awaiting-ocr"
        if is_template and (self.verbatimHolding is not None or self.illustrative is None):
            raise ValueError("a template has no verbatimHolding and must carry `illustrative`")
        if not is_template and (self.verbatimHolding is None or self.illustrative is not None):
            raise ValueError("a real record needs a verbatimHolding and no `illustrative` block")
        if self.ocrMetadata.verifiedByHuman != (self.status == "human-verified"):
            raise ValueError("verifiedByHuman must be true exactly when status is human-verified")
        if is_template != self.caseNumber.startswith("SAMPLE-"):
            raise ValueError("SAMPLE- case numbers are for templates only, and a template may not claim a Board case number")
        if is_template and self.decisionDate is not None:
            raise ValueError("a template has no decision date")
        return self

    @field_validator("caseNumber")
    @classmethod
    def case_number_shape(cls, v: str) -> str:
        if not re.fullmatch(r"(A-\d{4}|SAMPLE-\d{2})", v):
            raise ValueError(f"unexpected case number {v!r}")
        return v

    @field_validator("decisionDate")
    @classmethod
    def iso_date(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            date.fromisoformat(v)
        return v

    @field_validator("sourceUrl")
    @classmethod
    def https_url(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and not v.startswith("https://"):
            raise ValueError("sourceUrl must be https")
        return v


# --------------------------------------------------------------------------- extraction

MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
CASE_RE = re.compile(r"Case\s+No\.?\s*(A\s*-\s*\d{4})", re.I)
ZONE_RE = re.compile(r"\b(?:in|within)\s+the\s+((?:R|RE|RC|RT|RNC|NR|CRT|CRN|CR|EOF|IM|IL|IH|AR|TLD|TMD|THD|RA|RMH)(?:-[\dA-Z.]+)*C?)\s+Zone", re.I)
# The decision may follow a footnote marker on its own line ("Decision of the Board:\n\n1\n\nAdministrative appeal DENIED.").
DECISION_RE = re.compile(r"Decision\s+of\s+the\s+Board\s*:\s*(?:\d{1,2}\s+)?(.{0,200}?)(?:\.\s|\n\s*\n)", re.I | re.S)
DATE_RE = re.compile(rf"Effective\s+Date\s+of\s+(?:Opinion|Resolution)\s*:\s*({MONTHS})\s+(\d{{1,2}})\s*,\s*(\d{{4}})", re.I)
CITE_RE = re.compile(r"(?:§+|Sections?)\s*(59[-.](?:\d+|[A-Z])(?:\.[\dA-Za-z]+)*)")
# The dispositive sentence: "Accordingly, the requested variance ... is granted, subject to ..." It
# must name the request and the disposition within one sentence.
# "[^.]" alone would stop at the decimal point in "a 1.7 foot variance", so ".digit" is allowed too.
ACCORDINGLY_RE = re.compile(r"Accordingly,?\s+(?:[^\n.]|\.\d){0,80}?(?:variances?|appeal|petition|application)(?:[^.]|\.\d){0,220}?\b(granted|denied|dismissed|affirmed)\b", re.I)
# Appeals: "The appeal in Case A-6941 is DENIED." / "... and the appeal in Case A-6898 is consequently dismissed".
CASE_DISPOSITION_RE = re.compile(r"(?:^|(?<=\.\s))[^.\n]{0,200}?\bin\s+Case\s+(?:No\.\s*)?A-\d{4}\b(?:[^.]|\.\d){0,200}?\b(granted|denied|dismissed)\b", re.I | re.M)
CONDITION_RE = re.compile(r"^\s*\d{1,2}\.\s+\S")
SECTION_START_RE = re.compile(r"^\s*(CONCLUSIONS?\s+OF\s+LAW|FINDINGS\s+OF\s+LAW|OPINION\s+OF\s+THE\s+BOARD|HOLDING|DISCUSSION)\s*$", re.M)
RESOLVED_RE = re.compile(r"(BE\s+IT\s+RESOLVED[\s\S]{0,600}?\.)(?=\s*\n)", re.I)
PAGE_HEADER_RE = re.compile(r"^\s*Case\s+No\.?\s*A-\d{4}\S*\s+Page\s+\d+\s*$", re.M | re.I)
# "... is an application by Petitioner Jane Doe for ...", "... filed by Appellant John Roe, charging ...",
# "... by Jane and John Doe (the "Petitioners") for ...": the span from "by" to the verb is the name.
PETITIONER_RE = re.compile(r"\s+(?:filed\s+)?by\s+.{2,200}?(?=,?\s+(?:for|charging|seeking|requesting|challenging|from)\b)", re.I | re.S)

NAMED_PARTY_RE = re.compile(r"\s+by\s+[^()]{2,160}?\s*\((?:the\s+)?[“\"]?(?:Petitioners?|Appellants?|Applicants?)[”\"]?\)", re.I)
ADDRESS_RE = re.compile(r"\blocated\s+at\b|\bLot\s+\d+,?\s+Block\b|\bParcel\s+[A-Z]?\d", re.I)

TAG_PATTERNS: dict[str, re.Pattern[str]] = {
    "Setback": re.compile(r"\bsetbacks?\b|\b(?:side|rear|front)\s+(?:yard|lot\s+line)", re.I),
    "Lot Coverage": re.compile(r"\blot\s+coverage\b", re.I),
    "Septic": re.compile(r"\bseptic\b", re.I),
    "Well": re.compile(r"\bwell\s+(?:and|&)\s+septic\b|\b(?:private|water|drinking)\s+well\b|\bwell\s+(?:site|location|water)\b", re.I),
    "Height": re.compile(r"\b(?:building|maximum|accessory\s+structure)\s+height\b|\bheight\s+(?:limit|of\s+\d)", re.I),
    "Licensing": re.compile(r"\blicen[cs](?:e|ing)\b", re.I),
}
ADU_RE = re.compile(r"accessory\s+(?:dwelling|apartment)|\bADU\b", re.I)


def clean(text: str) -> str:
    """Drop running page headers and collapse runs of blank lines."""
    text = PAGE_HEADER_RE.sub("", text)
    text = text.replace("\f", "\n")
    return re.sub(r"\n{3,}", "\n\n", text)


def one_paragraph(block: str) -> str:
    return re.sub(r"\s+", " ", block).strip()


def first_paragraph_after(text: str, heading: re.Match[str]) -> str:
    blocks = paragraphs(text[heading.end():heading.end() + 5000])
    return one_paragraph(blocks[0]) if blocks else ""


def extract_outcome(text: str) -> tuple[Optional[str], str]:
    """Returns (outcome, caseType)."""
    decision = DECISION_RE.search(text)
    line = one_paragraph(decision.group(1)) if decision else ""
    is_appeal = bool(re.search(r"administrative\s+appeal|\bappeal\s+of\b|charging\s+administrative\s+error", text[:4000], re.I))
    case_type = "Administrative Appeal" if is_appeal else "Variance"
    if re.search(r"RESOLUTION\s+TO\s+DISMISS|\bDISMISSED\b", text[:4000]):
        return "Dismissed", case_type
    if re.search(r"Motions?\s+to\s+Dismiss", line, re.I):
        # "County's Motion to Dismiss or for Summary Disposition GRANTED" ends the case.
        tail = text[decision.end() - 1 : decision.end() + 200] if decision else ""
        return ("Dismissed" if re.search(r"GRANTED", line + tail) else "Denied"), case_type
    if re.search(r"\bDENIED\b", line):
        return "Denied", case_type
    if re.search(r"\bGRANTED\b", line):
        if re.search(r"subject\s+to\s+the\s+following\s+conditions?", text, re.I) or re.search(r"WITH\s+CONDITIONS", line, re.I):
            return "Approved with Conditions", case_type
        return "Approved", case_type
    return None, case_type


def paragraphs(text: str) -> list[str]:
    """Blank-line separated blocks, rejoined where a page break split a sentence."""
    out: list[str] = []
    for block in re.split(r"\n\s*\n", text):
        if not block.strip():
            continue
        if out and not re.search(r"[.:;”\"')\]]\s*$", out[-1]):
            out[-1] = f"{out[-1]} {block}"
        else:
            out.append(block)
    return out


def holding_from(text: str, start: int) -> str:
    """The paragraph that starts at `start`, plus the numbered conditions or items that follow it."""
    blocks = paragraphs(text[start:start + 5000])
    out = [blocks[0]]
    if re.search(r"(?:conditions?|follows)\s*:\s*$", blocks[0].strip(), re.I):
        for block in blocks[1:]:
            if not CONDITION_RE.match(block):
                break
            out.append(block)
    return one_paragraph(" ".join(out))[:1800]


OUTCOME_WORD = {"Approved": "granted", "Approved with Conditions": "granted", "Denied": "denied", "Dismissed": "dismissed"}


def extract_holding(text: str, outcome: str) -> Optional[str]:
    """The dispositive passage. It must agree with the outcome, so a dissent's "must be granted"
    is never taken as the holding of a denial."""
    want = OUTCOME_WORD[outcome]
    for regex in (ACCORDINGLY_RE, CASE_DISPOSITION_RE):
        for match in regex.finditer(text):
            word = match.group(1).lower()
            if word == want or (want == "denied" and word == "affirmed"):
                return holding_from(text, match.start())
    decision = re.search(r"Decision\s+of\s+the\s+Board\s*:[^\n]*as\s+follows\s*:", text, re.I)
    if decision:
        return holding_from(text, decision.start())
    for heading in SECTION_START_RE.finditer(text):
        para = first_paragraph_after(text, heading)
        # Skip a parenthetical or a numbered statutory element; those are not the holding.
        if len(para) >= 40 and not re.match(r"[(\d]", para):
            return para[:1800]
    # Resolutions to dismiss carry their holding in the resolution itself.
    for m in RESOLVED_RE.finditer(text):
        para = one_paragraph(m.group(1))
        if re.search(r"dismiss|grant|den(?:y|ied)", para, re.I) and not re.search(r"opinion\s+stated\s+above", para, re.I):
            return para[:1800]
    return None


def extract_summary(text: str, case_number: str) -> Optional[str]:
    match = re.search(rf"Case\s+No\.?\s*{re.escape(case_number)}\s+is\s+an?\s+", text, re.I)
    if not match:
        return None
    rest = text[match.start() : match.start() + 1400]
    blank = re.search(r"\n\s*\n", rest)
    para = one_paragraph(rest[: blank.start()] if blank else rest)
    if not blank:
        # Text layers without blank lines: stop at the last full sentence.
        cut = para.rfind(". ", 0, 900)
        para = para[: cut + 1] if cut > 40 else para[:900]
    # Petitioners are private people; the record keeps the case, not their names or home address.
    para = PETITIONER_RE.sub("", para, count=1)
    para = NAMED_PARTY_RE.sub("", para)
    sentences = re.split(r"(?<=\.)\s+(?=[A-Z])", para)
    kept = [x for x in sentences if not ADDRESS_RE.search(x)]
    return " ".join(kept)[:900]


def extract_date(text: str) -> Optional[str]:
    m = DATE_RE.search(re.sub(r"\s+", " ", text[:5000]))
    if not m:
        return None
    try:
        return datetime.strptime(f"{m.group(1)} {m.group(2)} {m.group(3)}", "%B %d %Y").date().isoformat()
    except ValueError:
        return None


def extract_citations(text: str) -> list[str]:
    seen: list[str] = []
    for m in CITE_RE.finditer(text):
        cite = "§ " + m.group(1).replace("-", ".").rstrip(".")
        if cite not in seen:
            seen.append(cite)
    return seen[:20]


def extract_tags(request_text: str) -> list[str]:
    return [tag for tag, pattern in TAG_PATTERNS.items() if pattern.search(request_text)]


# --------------------------------------------------------------------------- provenance


def run(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=120).stdout
    except (subprocess.SubprocessError, FileNotFoundError):
        return ""


def measure_pdf(pdf: Path) -> tuple[Optional[int], Optional[int]]:
    """(pageCount, non-whitespace characters in the text layer) via poppler, when installed."""
    if not pdf.is_file():
        return None, None
    pages = None
    if shutil.which("pdfinfo"):
        m = re.search(r"^Pages:\s+(\d+)", run(["pdfinfo", str(pdf)]), re.M)
        pages = int(m.group(1)) if m else None
    chars = None
    if shutil.which("pdftotext"):
        chars = len(re.sub(r"\s", "", run(["pdftotext", str(pdf), "-"])))
    return pages, chars


def provenance_for(doc: Path, stem: str, pdf_dir: Optional[Path]) -> dict:
    sidecars = [doc.with_name(f"{stem}.provenance.json"), doc.parent / "provenance.json"]
    data: dict = {}
    for sc in sidecars:
        if sc.is_file():
            data = {k: v for k, v in json.loads(sc.read_text()).items() if k in PROVENANCE_KEYS}
            break
    marker_meta = doc.with_name(f"{stem}_meta.json")
    if "ocrEngine" not in data:
        data["ocrEngine"] = "marker" if marker_meta.is_file() else "unknown"
    if "pageCount" not in data and marker_meta.is_file():
        meta = json.loads(marker_meta.read_text())
        stats = meta.get("page_stats")
        if isinstance(stats, list):
            data["pageCount"] = len(stats)
    data.setdefault("sourcePdfName", f"{stem}.pdf")
    if pdf_dir and ("pageCount" not in data or "charCountBeforeOcr" not in data):
        pages, chars = measure_pdf(pdf_dir / data["sourcePdfName"])
        if pages is not None:
            data.setdefault("pageCount", pages)
        if chars is not None:
            data.setdefault("charCountBeforeOcr", chars)
    return data


# --------------------------------------------------------------------------- main


def find_documents(root: Path) -> list[tuple[Path, str]]:
    docs: dict[str, Path] = {}
    for path in sorted(root.rglob("*")):
        if path.suffix.lower() not in {".md", ".txt"} or path.name.endswith(".provenance.json"):
            continue
        stem = path.stem
        if stem.lower() in {"readme"}:
            continue
        # Marker writes <stem>/<stem>.md; prefer that over any stray copies.
        if stem not in docs or path.parent.name == stem:
            docs[stem] = path
    return [(p, s) for s, p in docs.items()]


def parse_document(path: Path, stem: str, jurisdiction: str, pdf_dir: Optional[Path]) -> PrecedentRecord:
    raw = path.read_text(encoding="utf-8", errors="replace")
    text = clean(raw)
    case = CASE_RE.search(text)
    if not case:
        raise ValueError("no case number (Case No. A-####) found")
    case_number = re.sub(r"\s+", "", case.group(1)).upper()
    outcome, case_type = extract_outcome(text)
    if outcome is None:
        raise ValueError("no decision line (GRANTED / DENIED / DISMISSED) found")
    holding = extract_holding(text, outcome)
    if not holding:
        raise ValueError("no holding paragraph found (Accordingly ... / CONCLUSIONS OF LAW / OPINION OF THE BOARD)")
    summary = extract_summary(text, case_number)
    if not summary:
        raise ValueError("no opening description paragraph (Case No. ... is an application ...) found")
    zone = ZONE_RE.search(text)
    prov = provenance_for(path, stem, pdf_dir)
    missing = [k for k in ("pageCount", "charCountBeforeOcr") if k not in prov]
    if missing:
        raise ValueError(f"provenance incomplete ({', '.join(missing)}): add a sidecar or pass --pdf-dir")
    request_text = summary + " " + holding
    return PrecedentRecord(
        id=case_number,
        caseNumber=case_number,
        caseType=case_type,  # type: ignore[arg-type]
        decisionDate=extract_date(text),
        jurisdictionId=jurisdiction,
        zone=zone.group(1).upper() if zone else None,
        outcome=outcome,  # type: ignore[arg-type]
        bottleneckTags=extract_tags(request_text),  # type: ignore[arg-type]
        mentionsAdu=bool(ADU_RE.search(text)),
        summary=summary,
        verbatimHolding=holding,
        citations=extract_citations(text),
        status="machine-extracted",
        sourceUrl=prov.get("sourceUrl"),
        ocrMetadata=OcrMetadata(
            sourcePdfName=prov.get("sourcePdfName"),
            pageCount=int(prov["pageCount"]),
            charCountBeforeOcr=int(prov["charCountBeforeOcr"]),
            ocrEngine=str(prov["ocrEngine"]),
            verifiedByHuman=False,
        ),
    )


def better(a: PrecedentRecord, b: PrecedentRecord) -> PrecedentRecord:
    """Which of two records for the same case to keep."""
    rank = {"human-verified": 2, "machine-extracted": 1, "template-awaiting-ocr": 0}
    if rank[a.status] != rank[b.status]:
        return a if rank[a.status] > rank[b.status] else b
    return a if len(a.verbatimHolding or "") >= len(b.verbatimHolding or "") else b


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--input", type=Path, default=Path("ocr_output"))
    ap.add_argument("--output", type=Path, default=Path("src/data/precedents/md-montgomery-county.json"))
    ap.add_argument("--pdf-dir", type=Path, default=None, help="folder with the source PDFs, for page and character counts")
    ap.add_argument("--jurisdiction", default="md-montgomery-county")
    ap.add_argument("--errors", type=Path, default=Path("ingest_errors.log"))
    args = ap.parse_args(argv)

    if not args.input.is_dir():
        print(f"No input folder at {args.input}", file=sys.stderr)
        return 2

    existing: dict = {}
    if args.output.is_file():
        existing = json.loads(args.output.read_text())
    kept: dict[str, PrecedentRecord] = {}
    for rec in existing.get("records", []):
        try:
            r = PrecedentRecord.model_validate(rec)
        except ValidationError as e:
            print(f"Existing record {rec.get('id')} is invalid and was dropped: {e.errors()[0]['msg']}", file=sys.stderr)
            continue
        kept[r.caseNumber] = r

    errors: list[str] = []
    parsed = 0
    for path, stem in find_documents(args.input):
        try:
            rec = parse_document(path, stem, args.jurisdiction, args.pdf_dir)
        except (ValueError, ValidationError) as e:
            msg = e.errors()[0]["msg"] if isinstance(e, ValidationError) else str(e)
            errors.append(f"{path}: {msg}")
            continue
        parsed += 1
        prior = kept.get(rec.caseNumber)
        if prior and prior.status == "human-verified":
            continue
        kept[rec.caseNumber] = better(prior, rec) if prior else rec

    def sort_key(r: PrecedentRecord):
        return (r.status == "template-awaiting-ocr", r.decisionDate is None, "" if r.decisionDate is None else r.decisionDate, r.caseNumber)

    records = sorted(kept.values(), key=sort_key)
    # Newest decisions first among real records; templates last.
    real = sorted((r for r in records if r.status != "template-awaiting-ocr"), key=lambda r: (r.decisionDate or "", r.caseNumber), reverse=True)
    templates = [r for r in records if r.status == "template-awaiting-ocr"]

    out = {
        **{k: v for k, v in existing.items() if k not in {"records", "generatedAt", "pipeline"}},
        "schemaVersion": SCHEMA_VERSION,
        "jurisdictionId": args.jurisdiction,
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "pipeline": {
            "script": "scripts/ingest_ocr_rulings.py",
            "documentsParsed": parsed,
            "documentsRejected": len(errors),
            "ocrGateChars": LOCAL_OCR_THRESHOLD,
        },
        "records": [r.model_dump() for r in real + templates],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    args.errors.write_text("".join(f"{line}\n" for line in errors), encoding="utf-8")

    print(f"Parsed {parsed} document(s), rejected {len(errors)} (see {args.errors}).")
    print(f"Wrote {len(real)} record(s) and {len(templates)} template(s) to {args.output}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
