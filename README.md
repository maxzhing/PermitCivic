# PermitClear

An open-source civic zoning diagnostic engine and structured municipal dataset, starting with accessory dwelling units (ADUs) in **Montgomery County, Maryland** after the October 5, 2026 overhaul (**Ordinance 20-36 / ZTA 26-06**).

A homeowner describes a project (jurisdiction, zone, structure type, floor area). PermitClear runs it through a deterministic, version-stamped JSON ruleset and returns:

- a verdict: `LIKELY ALLOWED`, `CONDITIONAL / NEEDS VARIANCE`, `RESTRICTED` or `INSUFFICIENT INFO`
- a rule audit where every `PASS` / `WARNING` / `BLOCKER` cites a code section
- hidden bureaucratic traps with estimated dollar impacts
- an agency-by-agency checklist (DHCA, DPS, WSSC, Municipality) in filing order
- three specific questions to ask the inspector
- a confidence score with the reason it landed there (see [Confidence model](#confidence-model))
- an upfront soft-cost strip: county and utility filing fees, code-mandated hardware (NFPA 13D sprinklers) and the architectural revision fees a pre-design check avoids
- a shareable link that reopens the same project (see [Shareable links](#shareable-links))

Below the workbench, a **Board of Appeals Variance Precedents (Sample Archive)** shows six common ADU variance situations (tight R-60 side setbacks, RE-2 septic reserve conflicts, Takoma Park split jurisdiction, historic district review, lot coverage overages, garage conversion height). Filter by outcome or topic, open a case for the bottleneck and the ruling, and load a similar project into the workbench in one click. **These six cases are illustrative composites, not records of specific Board cases**; see [Variance precedents sample](#variance-precedents-sample).

A second tab, **What Does Everything Mean? (Simple Guide)**, explains the vocabulary (setbacks, lot coverage, NFPA 13D, DHCA vs DPS, WSSC, Board of Appeals and more) in 12 searchable cards and a 3-step "how a permit happens" timeline, for homeowners who have never read a zoning code.

## How the deterministic + Gemini hybrid works

1. **The rule engine decides.** `runDeterministicChecks()` in `src/lib/deterministicEngine.ts` evaluates the project against `data/moco-adu-rules.json` and produces a complete `AnalysisReport`: verdict, flags, traps, fees, checklist and questions. Same inputs, same output, every time, and every number traces to a line of JSON.
2. **Gemini explains, optionally.** If `GEMINI_API_KEY` is set and the document has at least 100 characters of text, `gemini-3.5-flash-lite` (JSON mode, schema-constrained, minimal thinking) receives the engine's report plus the document. It may rewrite the plain-English summary, add up to three traps it finds in the document, and write the inspector questions. The merge step in `src/lib/gemini.ts` keeps the engine's verdict, flags, fees and checklist untouched and never touches the confidence score, which the engine computes.
3. **Anything else falls back.** Each model in `GEMINI_MODELS` is tried in turn; each attempt is cut off at 6.5 s and all attempts share one 6.5 s budget, so a slow free tier falls back to the deterministic report in about 6.5 s. Every failure is logged with `console.error` including the HTTP status and Google's exact error message (visible in Vercel's function logs). An invalid API key stops the chain immediately. If no model succeeds, the API returns the deterministic report with `analysisMode: "DETERMINISTIC_ENGINE"` and a `modeReason`. The UI never shows an error for this.

Why not let the model answer directly? General chatbots learned the pre-2026 rules (the 1,200 sq ft cap, owner occupancy), answer without citations, and get the filing order wrong. A versioned ruleset can be audited, corrected and diffed.

## Legislative status (dataset v2026.12.05-r7, reviewed 2026-12-05)

| Measure | Status | What the engine applies |
| --- | --- | --- |
| **Ordinance 20-36 (ZTA 26-06)** | Enacted Sept 15, 2026; in effect Oct 5, 2026 | ADU floor area up to 75% of the main house (1,200 sq ft cap removed); detached accessory structure setbacks of 5 ft side / 5 ft rear in R-40, R-60 and R-90, 12 ft side / 7 ft rear in R-200, 17 ft side / 35 ft rear in RE-1, RE-2 and RE-2C |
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
| `GEMINI_MODELS` | No | Comma-separated models tried in order. Default `gemini-3.5-flash-lite,gemini-2.5-flash-lite`. Free-tier quotas are per model, so a 429 on one often succeeds on the next. `gemini-2.0-flash` is not a default because Google shut it down on June 1, 2026. |
| `NEXT_PUBLIC_FEEDBACK_EMAIL` | No | Inbox for the footer's **Verify or Report a Zoning Rule** link. Without it, the link opens a pre-filled email with no recipient. Inlined at build time, so redeploy after changing it. |

```bash
npm run build && npm start
```

### Deploy on Vercel (Hobby tier)

Import this repository in Vercel and deploy; the app is at the repository root, so no Root Directory setting is needed. The framework preset (Next.js), build command and output are detected automatically. Optionally add `GEMINI_API_KEY` and `NEXT_PUBLIC_FEEDBACK_EMAIL` under Project Settings, Environment Variables. API routes declare `maxDuration = 30`, within Hobby limits.

There is no database. The ruleset is a JSON file bundled at build time; uploaded PDFs are parsed in memory and not stored. Uploads are limited to 4 MB to stay under Vercel's 4.5 MB request-body limit.

## Zoning districts covered

All seven Montgomery County residential detached zones where ADUs are most often built:

| Zone | Min lot (sq ft) | Max coverage | ADU setbacks (side / rear) | ADU height | Notes |
| --- | ---: | ---: | --- | ---: | --- |
| R-40 | 4,000 | 35% | 5 / 5 ft | 20 ft | |
| R-60 | 6,000 | 35% | 5 / 5 ft | 20 ft | |
| R-90 | 9,000 | 30% | 5 / 5 ft | 20 ft | |
| R-200 | 20,000 | 25% | 12 / 7 ft | 20 ft | |
| RE-1 | 40,000 | 15% | 17 / 35 ft | 25 ft | Estate zone: `WELL-SEPTIC-01` |
| RE-2 | 87,120 | 10% | 17 / 35 ft | 25 ft | Estate zone: `WELL-SEPTIC-01` |
| RE-2C | 87,120 | 10% | 17 / 35 ft | 25 ft | Estate zone: `WELL-SEPTIC-01` |

R-40 and the RE values are maintainer-supplied dataset values (recorded in `verification.notes`); confirm them against the current Zoning Ordinance before filing.

**`WELL-SEPTIC-01` (WARNING, RE-1 / RE-2 / RE-2C).** Estate zones typically rely on a private well and septic system. The DPS Well and Septic Section must verify reserve drain field capacity before the building permit is approved. The engine adds the warning, a cost trap (percolation testing and possible drain field expansion), a checklist step and an inspector question.

## Confidence model

The confidence score is computed by the engine from what it actually knows, not guessed by a model. Values live in `confidenceModel` in the JSON.

| Signal | Effect |
| --- | --- |
| Base | 58 |
| Document has a text layer (≥ 100 characters) | +12 |
| Scanned PDF (< 100 characters) | −10, "scanned PDF lacks text layer" |
| Lot size and main house size both provided, and the estimated footprint is smaller than the lot | +9 |
| ADU floor area provided | +6 |
| Zone is one of the 7 verified districts | +7 |
| Unincorporated county (no municipal overlay) | +4 |
| RE-1 / RE-2 / RE-2C | −6, "on-site well & septic capacity requires DPS field test" |
| **Override:** Rockville or Gaithersburg | 97, "Statutory municipal carve-out verified in MoCo Code § 59.3.3.3.A" |
| **Override:** owner already holds 2 or more ADUs | 96, "Statutory 2-ADU ownership cap verified in Bill 41-26" |

The result is clamped to 52–98, and `confidenceReason` lists each adjustment that applied (for the R-60 cottage preset, 96: "Base 58: text-layer document verified (+12), lot and main house size provided (+9), ADU size provided (+6), zone is a verified district (+7), county jurisdiction confirmed (+4)."). Overrides exist because a statutory carve-out or cap is a certain answer regardless of document quality.

## Shareable links

The workbench keeps its inputs in the page URL (updated with `history.replaceState`, debounced 250 ms, so no history entry per keystroke). A plain visit keeps a clean address until you change something. **Copy Shareable Link**, next to **Copy Markdown Report**, copies a link for the report on screen.

| Param | Values |
| --- | --- |
| `jurisdiction` | `unincorporated`, `rockville`, `gaithersburg`, `takoma-park` |
| `zone` | `R-40`, `R-60`, `R-90`, `R-200`, `RE-1`, `RE-2`, `RE-2C` |
| `aduType` | `detached`, `attached`, `garage-conversion` |
| `sqft`, `houseSqft`, `lotSqft` | ADU, main house and lot area in sq ft |
| `nearTransit`, `sprinklers`, `affordable` | `1` / `0` (also `true` / `false`) |
| `ownedAdus` | ADUs the owner already has |

Example: `/?jurisdiction=unincorporated&zone=R-60&aduType=detached&sqft=750&houseSqft=2200&lotSqft=7500&nearTransit=0&sprinklers=1&ownedAdus=0&affordable=0#modes`

A shared link fills the form and scrolls to the workbench; the recipient presses **Run Regulatory Diagnostic** to see the verdict (the free API is not called on page load). Unknown or malformed params are ignored.

## Soft-cost summary

Computed by `buildSoftCosts()` in the engine and returned as `softCostSummary` on every report:

| Cell | Unincorporated MoCo | Notes |
| --- | --- | --- |
| Filing fees | $615 DHCA + ~$1,200 DPS + ~$350 WSSC = **~$2,165** | With the affordability commitment (FEE-01): **~$350 WSSC only**. Takoma Park: DPS + WSSC + the city rental license. Rockville and Gaithersburg: set by the city. |
| Hardware | **$8,000–$18,000** NFPA 13D sprinklers | Only when FIRE-01 applies (detached ADU or garage conversion); otherwise $0 |
| Savings | **$3,500–$8,000** | Architectural revision fees avoided by catching design-level issues before drawings |

The DHCA fee is the dataset's statutory figure. The DPS, WSSC and savings figures are planning estimates kept in `softCostSummary` in the dataset (marked `"estimate": true`) so they can be corrected in one place.

## Variance precedents sample

`data/moco-variance-precedents.json` (served at `/data/moco-variance-precedents.json`) holds six cases with outcome, topic categories, related rule IDs, the bottleneck, the ruling, a takeaway, citations and a workbench scenario. Its `provenance` is `ILLUSTRATIVE`: each case is a composite written to show how the Board of Appeals variance standard (Zoning Code § 59.7.3.2) treats a common ADU situation. None is the record of a specific Board case, the rulings are not legal precedent, and the `SAMPLE-0n` IDs are not county case numbers. The plan is to replace them with real decisions as the local OCR pipeline digitizes the Board's scanned archive; real entries should carry the Board case number and a link to the decision. `src/lib/precedents.ts` validates the enumerated fields, so a bad zone, outcome or category fails `npm run build`.

## Interface and motion

- Two view tabs (in the sticky header from `md` up and directly above the workbench) share a sliding pill and cross-fade the views; the workbench keeps its inputs and results while the guide is open. The guide is code-split and loads on first open or tab hover.
- The schematic site plan springs between zones, draws the setback envelope in on zone change and turns rose with a pulsing **COVERAGE LIMIT EXCEEDED** badge when the estimated footprint goes over the zone's coverage limit, or **FOOTPRINT EXCEEDS LOT AREA** (house drawn rose, filling the lot) when it is as large as the lot itself. It uses the same estimate as the engine (`src/lib/coverage.ts`).
- Toggles show their fee or cost impact (for example `-$615 DHCA + DPS fees waived`).
- Results cascade in: verdict card, a confidence count-up, staggered rule pills and trap cards, and a spring completion bar on the checklist.
- Everything runs through `<MotionConfig reducedMotion="user">`; with *prefers-reduced-motion* the page skips transforms, count-ups and pulses.

## Architecture

```
data/
  moco-adu-rules.json          The open dataset (single source of truth)
  moco-variance-precedents.json  Illustrative Board of Appeals variance sample (6 cases)
src/
  app/
    page.tsx                   Landing page + workbench (server component)
    api/extract-pdf/route.ts   PDF text extraction (pdf-parse) or built-in sample text
    api/analyze/route.ts       Deterministic engine, then optional Gemini enrichment
    data/moco-adu-rules.json/  Serves the dataset as a static file at /data/moco-adu-rules.json
    data/moco-variance-precedents.json/  Serves the precedents sample the same way
  lib/
    deterministicEngine.ts     runDeterministicChecks(): rules -> AnalysisReport
    rules.ts                   Typed import of the dataset (schema checked at build time)
    gemini.ts                  @google/genai call in JSON mode, merge + validation
    sampleDocs.ts              3 built-in Montgomery County document excerpts
    motion.ts                  Shared easing curves, springs and press feedback
    report.ts                  Markdown export for the report and checklist
    softCosts.ts               Formatting for the soft-cost strip and Markdown
    scenario.ts                URL query <-> workbench scenario (shareable links)
    precedents.ts              Typed, validated import of the precedents sample
    types.ts                   AnalysisReport and input types
  components/                  Client components (framer-motion lives only here)
    Workbench.tsx              Document picker, project form, site plan, results
    SimpleGuide.tsx            The Simple Guide tab (loaded on demand)
    ResultsReport.tsx          Verdict, soft-cost strip, audit, traps, checklist, copy/share
    VariancePrecedents.tsx     Filterable precedents sample with "Load Similar Scenario"
    ModeTabs.tsx, ModeViews.tsx, ModeContext.tsx   Tab state and view switching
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

`municipality` is one of `UNINCORPORATED`, `ROCKVILLE`, `GAITHERSBURG`, `TAKOMA_PARK`. `zone` is one of `R-40`, `R-60`, `R-90`, `R-200`, `RE-1`, `RE-2`, `RE-2C`. `aduType` is one of `DETACHED`, `ATTACHED`, `GARAGE_CONVERSION`. The last six inputs are optional; defaults are a 2,000 sq ft house, the zone's minimum lot size, not near transit, no sprinklers, no other ADUs owned, no affordability commitment.

Returns an `AnalysisReport` plus `analysisMode` (`GEMINI_ENRICHED` or `DETERMINISTIC_ENGINE`), `modeReason`, the dataset version and the normalized inputs.

```ts
export interface AnalysisReport {
  verdict: "LIKELY ALLOWED" | "CONDITIONAL / NEEDS VARIANCE" | "RESTRICTED" | "INSUFFICIENT INFO";
  confidenceScore: number; // 52-98, see Confidence model
  confidenceReason: string;
  plainEnglishSummary: string;
  estimatedTimeline: string;
  deterministicFlags: Array<{ ruleId: string; status: "PASS" | "WARNING" | "BLOCKER"; label: string; citation: string }>;
  hiddenTraps: Array<{ title: string; explanation: string; ruleCitation: string; estimatedCostImpact: string }>;
  actionChecklist: Array<{ stepNumber: number; action: string; agency: "DHCA" | "DPS" | "WSSC" | "Municipality"; requiredFormOrDoc: string; estimatedFee: string; proTip: string }>;
  questionsToAskInspector: string[];
  softCostSummary: SoftCostSummary; // filing fee lines, hardware range, savings range (see Soft-cost summary)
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
| `zones` | `R-40`, `R-60`, `R-90`, `R-200`, `RE-1`, `RE-2`, `RE-2C`: minimum lot size, lot coverage, detached accessory structure setbacks, height, `estateZone`, with citations |
| `wellSeptic` (`WELL-SEPTIC-01`) | DPS Well and Septic reserve field verification in the estate zones; test and expansion cost ranges |
| `confidenceModel` | Base, adjustments, overrides and clamp range for the confidence score |
| `lotCoverage` (`COV-01`) | Coverage method and the warning margin. Checked for every structure type: ground footprint = main house / 2, plus the ADU's floor area for a detached ADU or garage conversion (an attached or basement ADU adds none). Over the zone cap is a curable `BLOCKER` (`CONDITIONAL / NEEDS VARIANCE`); a footprint at or above the lot area is a non-curable `BLOCKER`, "House footprint exceeds total lot area", listed first, verdict `RESTRICTED` |
| `setbacks` (`SB-01`, `SB-02`) | Tight-lot threshold; nonconforming garage conversion and Board of Appeals variance cost/timeline |
| `fireSuppression` (`FIRE-01`) | NFPA 13D required for detached ADUs and garage conversions; cost range; WSSC meter impact |
| `licensing` (`LIC-01`) | Strict sequence: $615 DHCA Class 3 license and 30-day yard sign notice before DPS issues the building permit |
| `parking` (`PARK-01`, `PARK-02`) | One space outside 0.5 mi of Metrorail or the Purple Line; garage-conversion replacement |
| `utilities` (`UTIL-01`) | WSSC service review and System Development Charge |
| `municipalCarveOuts` (`JUR-01`) | Rockville and Gaithersburg: full carve-out (own zoning and permits). Takoma Park: partial (county zoning and DPS, city rental licensing and tree permits) |
| `ownerOccupancy` (`OWN-01`) | Owner occupancy no longer required (Bill 41-26, veto overridden Dec 1, 2026) |
| `ownershipCap` (`OWN-02`) | At most 2 ADUs per owner; a third is a `BLOCKER` |
| `affordabilityFeeWaiver` (`FEE-01`) | DHCA license and DPS permit fees waived for ADUs kept at or below 65% AMI for 10 years; WSSC and municipal fees not waived |
| `softCostSummary` | Planning estimates for the typical DPS permit and WSSC review fees, and the range of architectural revision fees avoided, plus which rule IDs count as design-level catches |

Every rule carries a `ruleId` that appears in the report, so any line of a verdict can be traced to the JSON. `src/lib/rules.ts` checks the file against a TypeScript schema with `satisfies`, so an edit that breaks the shape fails `npm run build`.

To add a jurisdiction, copy the file, change the values and stamp, and add an engine module that reads it.

## The local OCR compute bottleneck

Many county records, especially Board of Appeals variance decisions, exist only as flat scanned PDFs. Their text layer is empty or a handful of stray characters, so `pdf-parse` returns almost nothing. The built-in `scanned-variance` sample shows this: 14 pages, 36 selectable characters.

PermitClear handles it in three stages:

1. **Text-layer extraction** on the serverless function (`pdf-parse`), fast and cheap.
2. **Character gate:** under 100 selectable characters sets `needsLocalOCR: true`. The UI explains the bottleneck, the engine still runs on the structured inputs, and Gemini is skipped because there is no text to read.
3. **Local OCR:** layout-aware OCR models such as [Marker](https://github.com/VikParuchuri/marker) and [Surya](https://github.com/VikParuchuri/surya) turn scans into text. Batch-indexing the county's variance archive (thousands of pages) needs a high-VRAM GPU workstation with about 64 GB of RAM. That does not fit in a serverless function (no GPU, limited memory and execution time), so this stage runs offline and its output feeds back into the open dataset.

The landing page compares the three places this could run:

| | Free serverless cloud (Vercel) | 8 GB unified memory laptop | Dedicated local OCR node (64 GB RAM + high-VRAM GPU) |
| --- | --- | --- | --- |
| Text-layer PDFs | ~0.5 s extraction, 0 MB local VRAM | Fast | Fast |
| Scanned image PDFs (`charCount < 100`) | Fails; flagged `needsLocalOCR` | Small files, slowly | Runs |
| Marker / Surya + table extraction, 50+ page rulings | Not possible within function limits | Swaps to disk and stalls | Batch-processes thousands of scanned variance PDFs and plat tables offline |
| Output & cost | Live checks for typed PDFs, free tier | Spot checks only | Open JSON at zero recurring API cost |

## Feedback from builders, architects and researchers

The footer's **Verify or Report a Zoning Rule** link opens an email pre-filled with the dataset version and prompts for the rule ID, what the dataset says, what it should say, and a source. Corrections are applied to the JSON, the version stamp is bumped, and `verification.lastReviewed` is updated.

## Notes

- Built with Next.js 15 (App Router), TypeScript, Tailwind CSS 4, framer-motion (client components only), lucide-react, `@google/genai` and `pdf-parse`.
- Motion respects `prefers-reduced-motion`.
- `npm audit` reports a PostCSS advisory in the copy of PostCSS that Next.js 15 bundles internally; the fix ships in Next.js 16. It affects build-time CSS processing, not the deployed app.

## License

MIT
