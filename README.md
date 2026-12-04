# PermitClear

An open-source civic zoning diagnostic engine and structured municipal dataset, starting with accessory dwelling units (ADUs) in **Montgomery County, Maryland** after the October 5, 2026 overhaul (**Ordinance 20-36 / ZTA 26-06**).

A homeowner describes a project (jurisdiction, zone, structure type, floor area). PermitClear runs it through a deterministic, version-stamped JSON ruleset and returns:

- a verdict: `LIKELY ALLOWED`, `CONDITIONAL / NEEDS VARIANCE`, `RESTRICTED` or `INSUFFICIENT INFO`
- a rule audit where every `PASS` / `WARNING` / `BLOCKER` cites a code section
- hidden bureaucratic traps with estimated dollar impacts
- an agency-by-agency checklist (DHCA, DPS, WSSC, Municipality) in filing order
- three specific questions to ask the inspector

## How the deterministic + Gemini hybrid works

1. **The rule engine decides.** `runDeterministicChecks()` in `src/lib/deterministicEngine.ts` evaluates the project against `data/moco-adu-rules.json` and produces a complete `AnalysisReport`: verdict, flags, traps, fees, checklist and questions. Same inputs, same output, every time, and every number traces to a line of JSON.
2. **Gemini explains, optionally.** If `GEMINI_API_KEY` is set and the document has at least 100 characters of text, `gemini-2.5-flash` (JSON mode, schema-constrained) receives the engine's report plus the document. It may rewrite the plain-English summary, add up to three traps it finds in the document, and write the inspector questions. The merge step in `src/lib/gemini.ts` keeps the engine's verdict, flags, fees and checklist untouched and never lets Gemini raise the confidence score.
3. **Anything else falls back.** Each model in `GEMINI_MODELS` is tried in turn within a shared 24 s budget, and every failure is logged with `console.error` including the HTTP status and Google's exact error message (visible in Vercel's function logs). An invalid API key stops the chain immediately. If no model succeeds, the API returns the deterministic report with `analysisMode: "DETERMINISTIC_ENGINE"` and a `modeReason`. The UI never shows an error for this.

Why not let the model answer directly? General chatbots learned the pre-2026 rules (the 1,200 sq ft cap, owner occupancy), answer without citations, and get the filing order wrong. A versioned ruleset can be audited, corrected and diffed.

## Legislative status (dataset v2026.12.01-r4, reviewed 2026-12-04)

| Measure | Status | What the engine applies |
| --- | --- | --- |
| **Ordinance 20-36 (ZTA 26-06)** | Enacted Sept 15, 2026; in effect Oct 5, 2026 | ADU floor area up to 75% of the main house (1,200 sq ft cap removed); detached accessory structure setbacks of 5 ft side / 5 ft rear in R-90 and R-60, 12 ft side / 7 ft rear in R-200 |
| **Bill 41-26** | Vetoed Nov 27, 2026; veto overridden 10–0 on Dec 1, 2026 | Owner occupancy no longer required; cap of 2 ADUs per owner; DHCA license and DPS permit fees waived when the ADU is kept affordable at or below 65% of AMI for 10 years |
| **Municipal carve-outs** | Unchanged | Rockville and Gaithersburg run their own zoning and permits (county rules do not apply). Takoma Park is split: county zoning and DPS permits apply, the city issues rental licenses and tree permits, so only DPS fees can be waived there |

`legislativeHistory` in the JSON records these dates. Bill 41-26's own effective date is left `null`: county bills normally take effect 91 days after enactment unless the bill says otherwise, so confirm with DHCA before relying on the new ownership and fee rules for a filing.

> **Not legal advice.** The dataset is compiled from public Planning Board, DHCA and Council records (see `verification.sources` in the JSON). Lot coverage, minimum lot size and fee amounts are dataset values; confirm them with the issuing agency before filing.

## Quick start

```bash
npm install
```

```bash
cp .env.local.example .env.local   # optional: add GEMINI_API_KEY
```

```bash
npm run dev
```

Open http://localhost:3000 and click one of the three scenario buttons.

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | No | Enables Gemini enrichment. Server-only. |
| `GEMINI_MODELS` | No | Comma-separated models tried in order. Default `gemini-2.5-flash,gemini-2.5-flash-lite`. Free-tier quotas are per model, so a 429 on one often succeeds on the next. `gemini-2.0-flash` is not a default because Google shut it down on June 1, 2026. |
| `NEXT_PUBLIC_FEEDBACK_EMAIL` | No | Inbox for the footer's **Verify or Report a Zoning Rule** link. Without it, the link opens a pre-filled email with no recipient. Inlined at build time, so redeploy after changing it. |

```bash
npm run build && npm start
```

### Deploy on Vercel (Hobby tier)

Import this repository in Vercel and deploy; the app is at the repository root, so no Root Directory setting is needed. The framework preset (Next.js), build command and output are detected automatically. Optionally add `GEMINI_API_KEY` and `NEXT_PUBLIC_FEEDBACK_EMAIL` under Project Settings, Environment Variables. API routes declare `maxDuration = 30`, within Hobby limits.

There is no database. The ruleset is a JSON file bundled at build time; uploaded PDFs are parsed in memory and not stored. Uploads are limited to 4 MB to stay under Vercel's 4.5 MB request-body limit.

## Architecture

```
data/
  moco-adu-rules.json          The open dataset (single source of truth)
src/
  app/
    page.tsx                   Landing page + workbench (server component)
    api/extract-pdf/route.ts   PDF text extraction (pdf-parse) or built-in sample text
    api/analyze/route.ts       Deterministic engine, then optional Gemini enrichment
    data/moco-adu-rules.json/  Serves the dataset as a static file at /data/moco-adu-rules.json
  lib/
    deterministicEngine.ts     runDeterministicChecks(): rules -> AnalysisReport
    rules.ts                   Typed import of the dataset (schema checked at build time)
    gemini.ts                  @google/genai call in JSON mode, merge + validation
    sampleDocs.ts              3 built-in Montgomery County document excerpts
    report.ts                  Markdown export for the report and checklist
    types.ts                   AnalysisReport and input types
  components/                  Client components (framer-motion lives only here)
```

### API

**`POST /api/extract-pdf`**

- `multipart/form-data` with a `file` field (PDF, at most 4 MB), or
- JSON `{ "sampleDocId": "zta-26-06" | "dhca-class3" | "scanned-variance" }`

Returns `{ text, pageCount, charCount, needsLocalOCR, title, source }`. `charCount` counts non-whitespace characters; `needsLocalOCR` is `true` when `charCount < 100`.

**`POST /api/analyze`**

```json
{
  "documentText": "…",
  "documentTitle": "DPS ADU Guidelines",
  "userGoal": "Build a 750 sq ft cottage for my parents",
  "structuredInputs": {
    "municipality": "UNINCORPORATED",
    "zone": "R-60",
    "aduType": "DETACHED",
    "sqft": 750,
    "primaryDwellingSqFt": 2200,
    "lotSizeSqFt": 7500,
    "nearTransit": false,
    "sprinklersPlanned": true,
    "existingAdusOwned": 0,
    "affordableCommitment": false
  }
}
```

`municipality` is one of `UNINCORPORATED`, `ROCKVILLE`, `GAITHERSBURG`, `TAKOMA_PARK`. `aduType` is one of `DETACHED`, `ATTACHED`, `GARAGE_CONVERSION`. The last six inputs are optional; defaults are a 2,000 sq ft house, the zone's minimum lot size, not near transit, no sprinklers, no other ADUs owned, no affordability commitment.

Returns an `AnalysisReport` plus `analysisMode` (`GEMINI_ENRICHED` or `DETERMINISTIC_ENGINE`), `modeReason`, the dataset version and the normalized inputs.

```ts
export interface AnalysisReport {
  verdict: "LIKELY ALLOWED" | "CONDITIONAL / NEEDS VARIANCE" | "RESTRICTED" | "INSUFFICIENT INFO";
  confidenceScore: number; // 0-100
  plainEnglishSummary: string;
  estimatedTimeline: string;
  deterministicFlags: Array<{ ruleId: string; status: "PASS" | "WARNING" | "BLOCKER"; label: string; citation: string }>;
  hiddenTraps: Array<{ title: string; explanation: string; ruleCitation: string; estimatedCostImpact: string }>;
  actionChecklist: Array<{ stepNumber: number; action: string; agency: "DHCA" | "DPS" | "WSSC" | "Municipality"; requiredFormOrDoc: string; estimatedFee: string; proTip: string }>;
  questionsToAskInspector: string[];
}
```

## The ZTA 26-06 dataset schema

`data/moco-adu-rules.json` is meant to be read by people as well as code. Top-level keys:

| Key | What it holds |
| --- | --- |
| `datasetVersion`, `ordinance`, `enactedDate`, `effectiveDate`, `supersedes` | Version stamp. Enacted `2026-09-15`, effective `2026-10-05`. |
| `legislativeHistory` | Dates, votes and status for Ordinance 20-36 and Bill 41-26 |
| `verification` | Review status, date, notes on what is confirmed, source URLs, disclaimer |
| `floorArea` (`FA-01`) | ADU limited to 75% of the principal dwelling; legacy 1,200 sq ft cap recorded as removed |
| `zones` | `R-200`, `R-90`, `R-60`: minimum lot size, lot coverage, detached accessory structure setbacks (5/5 ft in R-60 and R-90, 12/7 ft in R-200) and height, with citations |
| `lotCoverage` (`COV-01`) | Coverage method and the warning margin |
| `setbacks` (`SB-01`, `SB-02`) | Tight-lot threshold; nonconforming garage conversion and Board of Appeals variance cost/timeline |
| `fireSuppression` (`FIRE-01`) | NFPA 13D required for detached ADUs and garage conversions; cost range; WSSC meter impact |
| `licensing` (`LIC-01`) | Strict sequence: $615 DHCA Class 3 license and 30-day yard sign notice before DPS issues the building permit |
| `parking` (`PARK-01`, `PARK-02`) | One space outside 0.5 mi of Metrorail or the Purple Line; garage-conversion replacement |
| `utilities` (`UTIL-01`) | WSSC service review and System Development Charge |
| `municipalCarveOuts` (`JUR-01`) | Rockville and Gaithersburg: full carve-out (own zoning and permits). Takoma Park: partial (county zoning and DPS, city rental licensing and tree permits) |
| `ownerOccupancy` (`OWN-01`) | Owner occupancy no longer required (Bill 41-26, veto overridden Dec 1, 2026) |
| `ownershipCap` (`OWN-02`) | At most 2 ADUs per owner; a third is a `BLOCKER` |
| `affordabilityFeeWaiver` (`FEE-01`) | DHCA license and DPS permit fees waived for ADUs kept at or below 65% AMI for 10 years; WSSC and municipal fees not waived |

Every rule carries a `ruleId` that appears in the report, so any line of a verdict can be traced to the JSON. `src/lib/rules.ts` checks the file against a TypeScript schema with `satisfies`, so an edit that breaks the shape fails `npm run build`.

To add a jurisdiction, copy the file, change the values and stamp, and add an engine module that reads it.

## The local OCR compute bottleneck

Many county records, especially Board of Appeals variance decisions, exist only as flat scanned PDFs. Their text layer is empty or a handful of stray characters, so `pdf-parse` returns almost nothing. The built-in `scanned-variance` sample shows this: 14 pages, 36 selectable characters.

PermitClear handles it in three stages:

1. **Text-layer extraction** on the serverless function (`pdf-parse`), fast and cheap.
2. **Character gate:** under 100 selectable characters sets `needsLocalOCR: true`. The UI explains the bottleneck, the engine still runs on the structured inputs, and Gemini is skipped because there is no text to read.
3. **Local OCR:** layout-aware OCR models such as [Marker](https://github.com/VikParuchuri/marker) and [Surya](https://github.com/VikParuchuri/surya) turn scans into text. Batch-indexing the county's variance archive (thousands of pages) needs a high-VRAM GPU workstation with about 64 GB of RAM. That does not fit in a serverless function (no GPU, limited memory and execution time), so this stage runs offline and its output feeds back into the open dataset.

## Feedback from builders, architects and researchers

The footer's **Verify or Report a Zoning Rule** link opens an email pre-filled with the dataset version and prompts for the rule ID, what the dataset says, what it should say, and a source. Corrections are applied to the JSON, the version stamp is bumped, and `verification.lastReviewed` is updated.

## Notes

- Built with Next.js 15 (App Router), TypeScript, Tailwind CSS 4, framer-motion (client components only), lucide-react, `@google/genai` and `pdf-parse`.
- Motion respects `prefers-reduced-motion`.
- `npm audit` reports a PostCSS advisory in the copy of PostCSS that Next.js 15 bundles internally; the fix ships in Next.js 16. It affects build-time CSS processing, not the deployed app.

## License

MIT
