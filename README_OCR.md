# OCR pipeline: Board of Appeals rulings → `src/data/precedents/<jurisdiction>.json`

Most Montgomery County Board of Appeals opinions are published as scanned images with no text layer. This pipeline turns them into validated JSON records that the web app shows in the rulings archive and attaches to the printed audit sheet. It runs offline, never on the serverless host.

```
PDFs ──► OCR (Marker on a GPU, or Tesseract on a CPU) ──► <stem>.md + provenance
     ──► scripts/ingest_ocr_rulings.py (extract, validate, dedupe) ──► src/data/precedents/<jurisdiction>.json
```

## What the bundled archive was built with

Be precise about this when you describe the project:

- **Source:** 78 variance opinions linked from the Board's opinions pages (<https://www.montgomerycountymd.gov/board-appeals/opinions>).
- **OCR engine:** **Tesseract 5.3.4 on a CPU** (English, 300 dpi grayscale, `--psm 1`), run with `scripts/ocr_pdfs.sh`. Marker was **not** used for the bundled records. Files at or above the 100-character gate were read from their text layer with pdftotext instead.
- **Result:** 75 records written and 3 rejected by the extractor (motions to dismiss whose wording it does not parse; see the error log below). Every record carries its real engine string in `ocrMetadata.ocrEngine`, and the home page telemetry counts them from the file.
- **Human review:** none yet. Every record is `"status": "machine-extracted"` with `"verifiedByHuman": false`. The site labels them "OCR-Extracted", not "verified".

## 1. Get the PDFs

Put the opinions in one folder named by case number (`A-6880.pdf`, `A-6963.pdf`, ...). Keep the original file names; the case number in the text is what identifies a record, and the file name is recorded as `sourcePdfName`.

## 2a. OCR with Marker (GPU, layout-aware)

Marker gives better reading order and tables than Tesseract on multi-column filings and plats. It needs PyTorch, and a CUDA GPU is strongly recommended.

```bash
pip install marker-pdf
```

One file:

```bash
marker_single pdfs/A-6880.pdf --output_dir ocr_output --output_format markdown --force_ocr
```

A whole folder:

```bash
marker pdfs --output_dir ocr_output --output_format markdown --force_ocr --workers 4
```

Marker writes `ocr_output/<stem>/<stem>.md` and `ocr_output/<stem>/<stem>_meta.json`. The ingest script reads both: a `_meta.json` beside the markdown records the engine as `marker` and takes the page count from its `page_stats`. `--force_ocr` OCRs every page even when a text layer exists; drop it to keep embedded text where there is some.

To record the exact Marker version instead of the bare word `marker`, add a sidecar (step 3).

## 2b. OCR with Tesseract (CPU), as used for the bundled archive

```bash
sudo apt-get install -y poppler-utils tesseract-ocr
```

```bash
scripts/ocr_pdfs.sh pdfs ocr_output https://assets.montgomerycountymd.gov/files 4
```

Arguments: the PDF folder, the output folder, an optional URL prefix for each PDF's public copy (written as `sourceUrl`), and the number of parallel jobs. For each PDF the script:

1. counts the characters in the text layer (whitespace removed);
2. at or above **100 characters** (the same gate the web app uses for `needsLocalOCR`), saves the text layer with `pdftotext -layout`;
3. below the gate, renders each page at 300 dpi grayscale with `pdftoppm` and OCRs it with `tesseract --psm 1 -l eng`;
4. writes `ocr_output/<stem>/<stem>.md` and the provenance sidecar.

It skips files that are already done, so it can be re-run after an interruption.

## 3. Provenance sidecar

`ocr_output/<stem>/<stem>.provenance.json` states how the text was produced. `scripts/ocr_pdfs.sh` writes it; for Marker, write it yourself if you want the version recorded.

```json
{
  "sourcePdfName": "A-6880.pdf",
  "sourceUrl": "https://assets.montgomerycountymd.gov/files/A-6880.pdf",
  "pageCount": 2,
  "charCountBeforeOcr": 0,
  "ocrEngine": "tesseract 5.3.4 (eng, 300 dpi, --psm 1)"
}
```

| Key | Meaning |
| --- | --- |
| `sourcePdfName` | File name of the original PDF |
| `sourceUrl` | Optional public `https` URL of the original, linked from each record |
| `pageCount` | Pages in the PDF |
| `charCountBeforeOcr` | Characters in the PDF's own text layer, whitespace removed. Below 100 means the file was an image scan |
| `ocrEngine` | The engine that actually produced the text, with version and settings. Never write an engine that did not run |

Without a sidecar the ingest script measures `pageCount` and `charCountBeforeOcr` from the PDF in `--pdf-dir` (with pdfinfo and pdftotext) and records the engine as `marker` if a Marker `_meta.json` is present, otherwise `unknown`.

## 4. Ingest

```bash
pip install "pydantic>=2"
```

```bash
python3 scripts/ingest_ocr_rulings.py --input ocr_output --pdf-dir pdfs --output src/data/precedents/md-montgomery-county.json --jurisdiction md-montgomery-county --errors ingest_errors.log
```

The script, for each document:

- extracts the case number, zone, outcome (`Approved`, `Approved with Conditions`, `Denied`, `Dismissed`), decision date, cited code sections and the holding, all with regular expressions (no language model);
- takes the holding verbatim: the "Accordingly, the requested variance ... is granted/denied" paragraph when it matches the outcome (so a dissent is never taken as the holding), else the opening of the conclusions of law, plus any numbered conditions;
- writes a short summary with petitioner names and street addresses removed;
- tags bottlenecks (`Setback`, `Lot Coverage`, `Septic`, `Well`, `Height`, `Licensing`) and whether the ruling mentions an accessory dwelling unit;
- validates the record with Pydantic. A record that fails validation, or a document with no recognisable case number or outcome, is written to the `--errors` log with the reason instead of the output.

It then removes duplicates by case number, keeps any record already marked `human-verified` in the existing output untouched, keeps the labeled templates, and writes the file with a `pipeline` block (documents parsed, rejected, gate size). The web app validates the file again at build time, so a malformed record fails `npm run build`.

The bundled run rejected `A-6898`, `A-6918` and `A-6938`: each is a motion to dismiss whose disposition is worded in a way the extractor does not recognise. They are left out rather than guessed.

## 5. Human verification

A machine-extracted record is a lead, not a citation. To verify one:

1. Open the PDF at `sourceUrl` and compare the case number, decision date, zone, outcome and the `verbatimHolding` text word for word. Fix OCR errors in the holding so it matches the PDF exactly.
2. Set `"verifiedByHuman": true` and `"status": "human-verified"`. The schema requires both together.
3. Commit the change. Re-running the ingest never overwrites a human-verified record.

The site then shows a "Human-verified" badge on that record, and the toggle and telemetry count it.

## Templates

Records `SAMPLE-01` to `SAMPLE-06` are labeled templates (`"status": "template-awaiting-ocr"`), not Board cases. They have no holding (`verbatimHolding` is `null`), carry an `illustrative` block that explains the situation, and exist so the "Load Similar Scenario" button can fill the workbench with a typical project. The schema forbids a template from claiming a real case number, a decision date or human verification.
