#!/usr/bin/env bash
# CPU OCR for a folder of ruling PDFs, writing the layout scripts/ingest_ocr_rulings.py reads.
#
#   scripts/ocr_pdfs.sh <pdf-dir> <out-dir> [source-url-prefix] [jobs]
#
# For each <stem>.pdf:
#   - Counts the characters in its text layer (pdftotext, whitespace removed).
#   - At or above the 100-character gate: saves the text layer as <out-dir>/<stem>/<stem>.md.
#   - Below the gate (an image-only scan): renders every page at 300 dpi grayscale with pdftoppm
#     and OCRs it with Tesseract (eng, --psm 1) into <out-dir>/<stem>/<stem>.md.
#   - Writes <out-dir>/<stem>/<stem>.provenance.json with the page count, the pre-OCR character
#     count and the exact engine used, so the precedents file never claims an engine that did
#     not run.
# Files already processed are skipped, so the script can be re-run after an interruption.
# Needs poppler-utils (pdfinfo, pdftotext, pdftoppm) and tesseract-ocr.
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "usage: $0 <pdf-dir> <out-dir> [source-url-prefix] [jobs]" >&2
  exit 2
fi
PDF_DIR=$1
OUT_DIR=$2
URL_PREFIX=${3:-}
JOBS=${4:-4}
GATE=100

for tool in pdfinfo pdftotext pdftoppm tesseract python3; do
  command -v "$tool" >/dev/null || { echo "missing $tool" >&2; exit 1; }
done
mkdir -p "$OUT_DIR"

TESS_VERSION=$(tesseract --version 2>&1 | head -n1 | awk '{print $2}')
POPPLER_VERSION=$(pdftotext -v 2>&1 | head -n1 | awk '{print $3}')
export OUT_DIR URL_PREFIX GATE TESS_VERSION POPPLER_VERSION

one() {
  local pdf=$1
  local stem
  stem=$(basename "$pdf" .pdf)
  local dir="$OUT_DIR/$stem"
  [[ -s "$dir/$stem.md" && -f "$dir/$stem.provenance.json" ]] && return 0
  mkdir -p "$dir"
  local pages chars engine
  pages=$(pdfinfo "$pdf" 2>/dev/null | awk '/^Pages:/ {print $2}')
  chars=$(pdftotext "$pdf" - 2>/dev/null | tr -d '[:space:]' | wc -c)
  if (( chars >= GATE )); then
    pdftotext -layout "$pdf" "$dir/$stem.md"
    engine="text-layer (pdftotext $POPPLER_VERSION)"
  else
    local tmp
    tmp=$(mktemp -d)
    pdftoppm -r 300 -gray "$pdf" "$tmp/p"
    : > "$dir/$stem.md"
    while IFS= read -r img; do
      tesseract "$img" - --psm 1 -l eng 2>/dev/null >> "$dir/$stem.md"
      printf '\n\n' >> "$dir/$stem.md"
    done < <(ls "$tmp"/p-*.pgm | sort -V)
    rm -rf "$tmp"
    engine="tesseract $TESS_VERSION (eng, 300 dpi, --psm 1)"
  fi
  STEM=$stem PAGES=$pages CHARS=$chars ENGINE=$engine python3 - "$dir/$stem.provenance.json" <<'PY'
import json, os, sys
url = os.environ["URL_PREFIX"]
data = {
    "sourcePdfName": os.environ["STEM"] + ".pdf",
    "pageCount": int(os.environ["PAGES"]),
    "charCountBeforeOcr": int(os.environ["CHARS"]),
    "ocrEngine": os.environ["ENGINE"],
}
if url:
    data["sourceUrl"] = url.rstrip("/") + "/" + os.environ["STEM"] + ".pdf"
with open(sys.argv[1], "w") as f:
    json.dump(data, f, indent=1)
PY
  echo "$stem: $pages pages, $chars chars before OCR, $engine"
}
export -f one

find "$PDF_DIR" -maxdepth 1 -iname '*.pdf' -print0 | sort -z | xargs -0 -n1 -P "$JOBS" bash -c 'one "$0"'
