# PermitClear · Open Zoning Compiler

An open-source zoning compiler: municipal accessory dwelling unit (ADU) rules, compiled from the ordinance into schema-validated, version-stamped JSON, and a deterministic engine that audits a project against them with a citation on every line.

**10 local codes** get a full lot check (size, setbacks, height, coverage, parking, owner occupancy, permits):

- Washington, D.C.: 11 DCMR, Zoning Regulations of 2016, as amended through Z.C. Order 25-12
- Montgomery County, Maryland: Ordinance 20-36 / ZTA 26-06 + Bill 41-26
- Howard County, MD: Howard County Zoning Regulations, as amended by Council Bill 3-2026
- Fairfax County, VA: Fairfax County Zoning Ordinance § 4102.7.B, Accessory Living Units, as amended November 17, 2026
- Arlington County, VA: Arlington County Zoning Ordinance (ACZO), edition in effect June 13, 2026, § 12.9.2
- Falls Church, VA: Falls Church City Code § 48-1222 and following, accessory dwellings, approved April 14, 2025
- Frederick County, MD: Frederick County Code § 1-19-8.212 and § 1-19-8.321, accessory dwelling units
- Carroll County, MD: Carroll County Ordinance 2026-11, County Code § 158.177
- Anne Arundel County, MD: Anne Arundel County Code § 18-10-125, accessory dwelling units
- Rockville, MD: City of Rockville Zoning Ordinance, in effect August 1, 2026, § 25.6.3.6

**20 states** get a check of what state law stops a city from refusing (`src/data/states/`): Arizona, Arkansas, California, Colorado, Hawaii, Idaho, Iowa, Maine, Maryland, Massachusetts, Montana, Nevada, North Carolina, Oregon, Rhode Island, Utah, Vermont, Virginia, Washington, West Virginia.

State checks do not hold a city's own numbers, and the page says so. A state with no readable law text is left out rather than guessed.

Type a place or city into the picker above the workbench, or use the coverage map. **Add a place** opens the schema, a valid template and an in-browser validator. See [Multi-jurisdiction rulesets](#multi-jurisdiction-rulesets) and [State ADU laws](#state-adu-laws).

A homeowner describes a project (jurisdiction, zone, structure type, floor area). PermitClear runs it through a deterministic, version-stamped JSON ruleset and returns:

- a verdict: `LIKELY ALLOWED`, `CONDITIONAL / NEEDS VARIANCE`, `RESTRICTED` or `INSUFFICIENT INFO`
- a rule audit where every `PASS` / `WARNING` / `BLOCKER` cites a code section
- hidden bureaucratic traps with estimated dollar impacts
- an agency-by-agency checklist (DHCA, DPS, WSSC, Municipality) in filing order
- up to four specific questions to ask the inspector
- a confidence score with the reason it landed there (see [Confidence model](#confidence-model))
- the permit and license fees (DHCA $615; the DPS building permit computed from the FY2027 fee schedule) and code-mandated hardware (NFPA 13D sprinklers)
- a whole-project planning budget: design and engineering, sitework and utilities, construction (the largest cost by far), sprinklers and fees, each with its basis and source
- a list of what the screen cannot check (easements, slopes, trees, stormwater, historic and HOA rules, building code, real construction cost)
- a shareable link that reopens the same project (see [Shareable links](#shareable-links))

Every result has an **Export Cited Permit Audit** button that prints a one-page **Pre-Filing Zoning & Sequence Audit Sheet**: timestamp, ruleset version and ordinance, the inputs, a rule table (rule, calculated value, code limit, status, citation), the agency sequence with wait periods, matching Board rulings for every WARNING or BLOCKER, and a disclaimer. Navigation and footer are hidden in print.

Below the workbench, the **Montgomery County Board of Appeals Variance Rulings** archive holds 75 real variance decisions extracted from the Board's published opinions (70 of them image-only scans run through OCR), plus six labeled templates. Each real record quotes the holding verbatim from the extracted text and links to the Board's PDF. None has been checked by a person yet, so the site labels them "OCR-Extracted", not "verified". See [Variance rulings archive](#variance-rulings-archive) and [README_OCR.md](README_OCR.md).

A second tab, **What Does Everything Mean? (Simple Guide)**, explains the vocabulary (setbacks, lot coverage, NFPA 13D, DHCA vs DPS, WSSC, Board of Appeals and more) in 12 searchable cards and a 4-step "how a permit happens" timeline, for homeowners who have never read a zoning code.

## How the deterministic + Gemini hybrid works

1. **The rule engine decides.** `runDeterministicChecks()` in `src/lib/deterministicEngine.ts` evaluates a Montgomery County project against the benchmark block of `src/data/rulesets/md-montgomery-county.json` (`extensions.mocoBenchmark`) and produces a complete `AnalysisReport`: verdict, flags, traps, fees, checklist and questions. Same inputs, same output, every time, and every number traces to a line of JSON.
2. **Gemini explains, optionally.** If `GEMINI_API_KEY` is set and the document has at least 100 characters of text, `gemini-3.5-flash-lite` (JSON mode, schema-constrained, minimal thinking) receives the engine's report plus the document. It may rewrite the plain-English summary, add up to three traps it finds in the document, and write the inspector questions. The merge step in `src/lib/gemini.ts` keeps the engine's verdict, flags, fees, checklist and timeline untouched and never touches the confidence score, which the engine computes. `src/lib/summaryGuard.ts` checks the rewritten summary: one that says the project complies, is approved or allowed, will get a permit or can be built, or a "likely allowed" under a stricter verdict, is discarded with the rest of that answer, and the next model or the engine's own summary is used. A "likely allowed" summary that drops the "on the numbers you entered" caveat gets it added back.
3. **Anything else falls back.** Each model in `GEMINI_MODELS` is tried in turn; each attempt is cut off at 6.5 s and all attempts share one 6.5 s budget, so a slow free tier falls back to the deterministic report in about 6.5 s. Every failure is logged with `console.error` including the HTTP status and Google's exact error message (visible in Vercel's function logs). An invalid API key stops the chain immediately. If no model succeeds, the API returns the deterministic report with `analysisMode: "DETERMINISTIC_ENGINE"` and a `modeReason`. The UI never shows an error for this.

Why not let the model answer directly? The county code is online, but the rules for one lot are spread across the zoning ordinance, the DPS development-standard sheets, DHCA's licensing rules and recent legislation. A versioned ruleset puts them in one place where every number can be audited, corrected and diffed, and a model cannot change it.

**Who it is for.** A homeowner deciding whether an ADU is worth paying an architect to design. It is a first screen: "Likely allowed" means the numbers entered meet the zoning standards, not that a permit will be issued. Every lot is different, and a surveyor, a designer and the agencies make the real call.

## Legislative status (dataset v2026.12.22-r10, reviewed 2026-12-22)

| Measure | Status | What the engine applies |
| --- | --- | --- |
| **Ordinance 20-36 (ZTA 26-06)** | Enacted Sept 15, 2026; in effect Oct 5, 2026 | ADU floor area up to 75% of the main house (1,200 sq ft cap removed); one ADU per lot, no short-term rental; a detached ADU meets the zone's accessory-structure standards (rear yard only; minimum side/rear setbacks of 5/5 ft in R-60 and R-90, growing 2 ft per foot of height over 15 ft and 2 ft per 2 ft of wall past 24 ft; 12/7 ft in R-200; 15/10 ft in RE-1 and RE-2; footprint no more than 50% of the house or 600 sq ft, whichever is greater). R-40 and RE-2C values are not yet verified against the DPS sheets |
| **Bill 41-26** | Vetoed Nov 2026; veto overridden 10–0 on Dec 1, 2026; **not yet in effect** (expected about March 2, 2027, 91 days after enactment; unverified) | Until then owner occupancy is still required. Once effective: owner occupancy removed; cap of 2 ADUs per owner; DHCA license and DPS permit fees waived when the ADU is kept affordable at or below 65% of AMI for 10 years |
| **Municipal carve-outs** | Unchanged | Rockville and Gaithersburg run their own zoning and permits (county rules do not apply). Takoma Park is split: county zoning and DPS permits apply, the city issues rental licenses and tree permits, so only DPS fees can be waived there |

`legislativeHistory` in the JSON records these dates. Bill 41-26's `expectedEffectiveDate` is an estimate: county bills normally take effect 91 days after enactment unless the bill says otherwise, so confirm with DHCA before relying on the new ownership and fee rules for a filing.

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
| R-40 | 6,000 | 35% | 5 / 5 ft | 20 ft |  Not read from a DPS sheet |
| R-60 | 6,000 | 35% | 5 / 5 ft | 20 ft |  |
| R-90 | 9,000 | 30% | 5 / 5 ft | 20 ft |  |
| R-200 | 20,000 | 25% | 12 / 7 ft | 35 ft |  |
| RE-1 | 40,000 | 15% | 15 / 10 ft | 50 ft | Estate zone: `WELL-SEPTIC-01` |
| RE-2 | 87,120 | 25% | 15 / 10 ft | 50 ft | Estate zone: `WELL-SEPTIC-01` |
| RE-2C | 87,120 | 25% | 15 / 10 ft | 50 ft | Estate zone: `WELL-SEPTIC-01` Not read from a DPS sheet |

R-40 and RE-2C are assumed from R-60 and RE-2 because their sheets could not be read; confirm them before filing.

**`WELL-SEPTIC-01` (WARNING, RE-1 / RE-2 / RE-2C).** Estate zones typically rely on a private well and septic system. The DPS Well and Septic Section must verify reserve drain field capacity before the building permit is approved. The engine adds the warning, a cost trap (percolation testing and possible drain field expansion), a checklist step and an inspector question.

## Confidence model

The confidence score is computed by the engine from what it actually knows, not guessed by a model. Values live in `confidenceModel` in the JSON.

| Signal | Effect |
| --- | --- |
| Base | 60 |
| Lot size and main house size both provided, and the estimated footprint is smaller than the lot | +9 |
| ADU floor area provided | +6 |
| Zone's accessory standards read from its DPS development-standards sheet | +7 |
| ADU height and longest wall entered (or no setback check applies: attached ADU, pre-2012 garage) | +6 |
| Unincorporated county (no municipal overlay) | +4 |
| Zone standards assumed, not yet read from the DPS sheet (R-40, RE-2C) | −6 |
| RE-1 / RE-2 / RE-2C | −6, "on-site well & septic capacity requires DPS field test" |
| **Override:** Rockville or Gaithersburg | 97, "Statutory municipal carve-out verified in MoCo Code § 59.3.3.3.A" |
| **Override:** owner already holds 2 or more ADUs | 96, the Bill 41-26 cap (once in effect) |

The document is not scored: the zoning check never reads it, only the optional AI summary does. The result is clamped to the model's range (52–88), and `confidenceReason` lists each adjustment that applied. Overrides exist because a statutory carve-out or cap is a certain answer regardless of the other inputs.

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

A shared link fills the form and scrolls to the workbench; the recipient presses the run button to see the verdict (the free API is not called on page load). Unknown or malformed params are ignored.

## Fees and whole-project budget

Computed by `buildSoftCosts()` and `buildProjectBudget()` in the engine and returned as `softCostSummary` and `projectBudget`:

| Line | Unincorporated MoCo | Notes |
| --- | --- | --- |
| DHCA | **$615** ($260 filing + $230 sign + $125 annual license) | Waived with the affordability commitment once Bill 41-26 takes effect |
| DPS building permit | Computed from the FY2027 fee schedule (about $0.88 per sq ft for new construction, with a minimum filing fee) | Other DPS permits (electrical, mechanical, drainage, right-of-way) and WSSC plumbing permits are listed without amounts |
| Hardware | **$8,000–$18,000** NFPA 13D sprinklers | Detached ADU always; attached ADU only when the house is sprinklered |
| Design and engineering, sitework and utilities, construction | Planning ranges by ADU type | Construction is marked as the largest cost. Ranges come from cited secondary sources and are listed as unverified |

Fees are a small share of an ADU. The budget card exists so nobody mistakes a $615 license for the cost of the project.

## Multi-jurisdiction rulesets

Each jurisdiction is one JSON file in `src/data/rulesets/`, listed in the registry `src/data/rulesets/index.ts`, typed by `src/types/ruleset.ts` and checked against the JSON Schema in `src/lib/rulesetSchema.ts` (served at `/schemas/ruleset.schema.json`). `src/lib/rulesets.ts` validates every registered file and the template when the page builds, so a malformed ruleset, a preset that names a missing zone, or an id that does not match its file name fails `npm run build`.

### Adding a jurisdiction

```bash
npm run new-jurisdiction -- va-arlington "Arlington County, VA" VA
```

This writes `src/data/rulesets/va-arlington.json` from `src/data/ruleset-template.json` and registers it. With no code changes the city then:

- appears in the workbench switcher, with its presets as one-click scenarios;
- runs on the generic engine and gets the same report as Montgomery County: verdict, confidence score with its reasoning, timeline, cost strip, rule audit, traps, tickable checklist, inspector questions, Markdown export, shareable link and the printed audit sheet;
- is served at `/data/rulesets/va-arlington.json` and opens in the header's dataset viewer.

Then replace every placeholder from the ordinance, cite each rule, and list anything taken from a secondary source under `verification.unverified` (the report shows those to users). Optional fields carry what differs by city, so nothing city-specific lives in the engine:

| Optional key | What it adds |
| --- | --- |
| `shortLabel` | Stamp for the header pill and switcher, e.g. `11 DCMR • ZR16` |
| `reliefBody` | Who grants zoning relief, named in summaries and the checklist |
| `presets` | One-click workbench scenarios |
| `traps` | Easy-to-miss rules, each with a citation, a cost impact and `when` conditions (`DETACHED`, `ATTACHED`, `RENTAL`, `ZONING_RELIEF`, `ROW_HOUSE`, `NOT_OWNER_OCCUPIED`, `ACCESSORY_APARTMENT`, `SECOND_PRINCIPAL_UNIT`) |
| `questions` | Questions for the zoning office, with the same conditions |
| `confidenceModel` | Points for each confidence adjustment; the engine's defaults apply when omitted |
| `softCosts` | A labeled estimate of design-revision fees avoided |
| `occupancy`, `houseForms`, `askAgency`, `sources` | Owner rule details; which houses may have a unit; rules the file does not hold, shown as questions; named links |
| `licensingAndSequence.steps[].agencyShort`, `.document` | Checklist badge and what to bring |

The confidence score works as in Montgomery County: it measures how complete and verifiable the inputs and the compiled rules are, not the odds of approval. For the generic engine it starts at 60 and adds or subtracts for lot and house size, unit size, lot width, rules read in the primary text, unverified filing-step values and an uncompiled building code; a statutory bar that cannot be waived sets it to 96.

| Key | What it holds |
| --- | --- |
| `ordinance` | Code, enacted, effective and last-reviewed dates, source URLs |
| `verification` | Status, notes, and the path and reason of every value not yet read in the primary text |
| `structureTypes` | Which of `DETACHED`, `ATTACHED`, `GARAGE_CONVERSION` the code allows, with display labels |
| `zones` | Per zone: minimum lot, coverage (and row-house coverage), side and rear setbacks, height, stories, principal-dwelling minimum, permission (by right, special exception, not permitted), citation |
| `floorAreaRules` | Size cap as a percentage of the house, optional hard cap, basis, which unit types it binds |
| `accessoryBuilding` | Footprint cap (fixed and as a share of the required rear yard), stories, permanent-access routes |
| `fireSuppression`, `parking` | Sprinkler triggers and cost range; spaces required and transit exemption |
| `licensingAndSequence` | Ordered agency steps with waits, fees and when each applies; owner occupancy; per-owner cap |
| `affordabilityWaiver`, `municipalCarveOuts` | Fee waiver for income-restricted units; towns that run their own rules |
| `extensions` | Jurisdiction-only data (the Montgomery County benchmark block lives here) |

`POST /api/analyze` takes `jurisdictionId`. Montgomery County keeps its benchmark engine (`runDeterministicChecks`, with document extraction and optional Gemini enrichment). Any other jurisdiction runs the generic engine, `runGenericEngine` in `src/lib/engine/generic.ts`, which evaluates permission, access, owner occupancy, principal-dwelling size, floor area, accessory footprint, height, lot coverage, setbacks, lot size, parking and sprinklers from the ruleset alone:

```json
{
  "jurisdictionId": "dc-washington",
  "genericInputs": { "zone": "R-2", "aduType": "DETACHED", "aduSqFt": 880, "houseSqFt": 1800, "lotSqFt": 3000, "lotWidthFt": 25, "houseForm": "SEMI_DETACHED", "accessoryStories": 2, "accessoryHeightFt": 21, "access": "ALLEY_15FT_300FT", "ownerOccupied": true, "accessoryBuildingExisting": false, "willRent": true }
}
```

Both engines return an `audit` block that the print sheet renders.

### Washington, D.C. notes

Read from the Zoning Regulations of 2016 as amended by the final rule in case 25-12 (July 10, 2026). Open points, also shown in the report:

- DOB and DLCP fees and review times are not in the zoning regulations and are not listed here.
- Sprinkler rules come from the D.C. Construction Codes (12 DCMR), which this file does not cover.

## State ADU laws

`src/lib/engine/stateLaw.ts` compares a project with one file per state (`src/types/stateLaw.ts`, checked by `src/lib/stateLaws.ts` at build time). Verdicts: `PROTECTED BY STATE LAW`, `YOUR CITY DECIDES`, `NOT COVERED`, `NOT IN EFFECT YET`, `INSUFFICIENT INFO`. Every line has a citation and a link, and each file lists what was not read. Files are served at `/data/states/<state>.json`.

```json
{ "stateId": "mt", "stateInputs": { "place": "city", "kind": "DETACHED", "aduSqFt": 800, "houseSqFt": 1600, "lotSqFt": 7500 } }
```

## Variance rulings archive

`src/data/precedents/md-montgomery-county.json` (served at `/data/precedents/md-montgomery-county.json`; the old `/data/moco-variance-precedents.json` path serves the same file) is written by `scripts/ingest_ocr_rulings.py`. Each record has `caseNumber`, `decisionDate`, `jurisdictionId`, `zone`, `outcome` (`Approved`, `Approved with Conditions`, `Denied`, `Dismissed`), `bottleneckTags` (`Setback`, `Lot Coverage`, `Septic`, `Well`, `Height`, `Licensing`), `summary`, `verbatimHolding`, the PDF link and `ocrMetadata` (`sourcePdfName`, `pageCount`, `charCountBeforeOcr`, `ocrEngine`, `verifiedByHuman`).

- 75 machine-extracted rulings: 66 approved with conditions, 7 denied, 2 dismissed. 3 documents were rejected by the extractor and left out.
- `ocrEngine` records what actually ran: Tesseract 5.3.4 on a CPU for the scans, and the PDF's own text layer for the rest. Marker was not used for this archive.
- `verifiedByHuman` is `false` on every record. The toggle reads "OCR-Extracted Rulings" vs "All" for that reason.
- `SAMPLE-01` to `SAMPLE-06` are templates (`template-awaiting-ocr`) with no holding, kept so "Load Similar Scenario" can fill the workbench. The validators reject a template that claims a Board case number or decision date.

The audit sheet attaches up to three real rulings for the flagged rules, preferring the same zone, then rulings that mention an ADU, then the most recent. Rulings are context, not precedent: the Board decides each variance on its own facts under § 59.7.3.2. The full pipeline is in [README_OCR.md](README_OCR.md).

## Interface and motion

- Two view tabs (in the sticky header from `md` up and directly above the workbench) share a sliding pill and cross-fade the views; the workbench keeps its inputs and results while the guide is open. The guide is code-split and loads on first open or tab hover.
- The schematic site plan springs between zones, draws the setback envelope in on zone change and turns rose with a pulsing **COVERAGE LIMIT EXCEEDED** badge when the estimated footprint goes over the zone's coverage limit, or **FOOTPRINT EXCEEDS LOT AREA** (house drawn rose, filling the lot) when it is as large as the lot itself. It uses the same estimate as the engine (`src/lib/coverage.ts`).
- Toggles show their fee or cost impact (for example `-$615 DHCA + DPS fees waived`).
- Results cascade in: verdict card, a confidence count-up, staggered rule pills and trap cards, and a spring completion bar on the checklist.
- Everything runs through `<MotionConfig reducedMotion="user">`; with *prefers-reduced-motion* the page skips transforms, count-ups and pulses.

## Architecture

```
scripts/
  ocr_pdfs.sh                  CPU OCR (pdftotext / Tesseract) with provenance sidecars
  ingest_ocr_rulings.py        OCR text -> validated precedents JSON (see README_OCR.md)
  new-jurisdiction.mjs         Scaffold and register a new jurisdiction
src/
  data/rulesets/               index.ts (registry) and one JSON file per local code
  data/states/                 index.ts and one JSON file per state law
  data/ruleset-template.json   Starting file for npm run new-jurisdiction
  data/precedents/             md-montgomery-county.json (75 rulings + 6 templates)
  types/ruleset.ts, precedent.ts
  app/
    page.tsx                   Landing page + workbench (server component)
    api/extract-pdf/route.ts   PDF text extraction (pdf-parse) or built-in sample text
    api/analyze/route.ts       Deterministic engine, then optional Gemini enrichment
    data/rulesets/*/, data/precedents/*/, schemas/ruleset.schema.json/  Static JSON routes
    data/moco-adu-rules.json/  The Montgomery County benchmark block, at its original URL
    data/moco-variance-precedents.json/  The precedents file, at its original URL
  lib/
    deterministicEngine.ts     runDeterministicChecks(): rules -> AnalysisReport
    rules.ts                   Typed import of the dataset (schema checked at build time)
    gemini.ts                  @google/genai call in JSON mode, merge + validation
    sampleDocs.ts              3 built-in Montgomery County document excerpts
    motion.ts                  Shared easing curves, springs and press feedback
    report.ts                  Markdown export for the report and checklist
    softCosts.ts               Formatting for the soft-cost strip and Markdown
    scenario.ts                URL query <-> workbench scenario (shareable links)
    precedents.ts              Validated precedents, matching for the audit sheet, OCR telemetry
    rulesets.ts, rulesetSchema.ts, rulesetTemplate.ts   Ruleset loading, JSON Schema + validator, template
    engine/generic.ts          runGenericEngine(): any unified ruleset -> rule rows, verdict, sequence
    engine/stateLaw.ts, stateLaws.ts   State law check, loader and validator
    places.ts, placeIndex.ts   Every place, with search
    audit.ts, auditServer.ts   Audit sheet data, built on the server for both engines
    types.ts                   AnalysisReport and input types
  components/                  Client components (framer-motion lives only here)
    Workbench.tsx              Document picker, project form, site plan, results
    SimpleGuide.tsx            The Simple Guide tab (loaded on demand)
    ResultsReport.tsx          Verdict, soft-cost strip, audit, traps, checklist, copy/share
    VariancePrecedents.tsx     Rulings archive: provenance badges, OCR-Extracted / All toggle, filters
    GenericWorkbench.tsx       Form for generic-engine jurisdictions (results use ResultsReport via src/lib/reportView.ts)
    StateWorkbench.tsx         Form for state law checks
    PlacePicker.tsx, CoverageMap.tsx   Place search and US map
    AuditSheet.tsx             Export button and the printed audit sheet
    SchemaSpecDrawer.tsx, SchemaValidator.tsx  "Add a city" drawer and in-browser validator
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
  softCostSummary: SoftCostSummary; // filing fee lines and hardware range (see Fees and whole-project budget)
}
```

## The ZTA 26-06 benchmark block

The Montgomery County benchmark engine reads `extensions.mocoBenchmark` in `src/data/rulesets/md-montgomery-county.json` (also served on its own at `/data/moco-adu-rules.json`). `src/lib/rules.ts` checks at build time that the unified fields of the file agree with this block. It is meant to be read by people as well as code. Top-level keys:

| Key | What it holds |
| --- | --- |
| `datasetVersion`, `ordinance`, `enactedDate`, `effectiveDate`, `supersedes` | Version stamp. Enacted `2026-09-15`, effective `2026-10-05`. |
| `legislativeHistory` | Dates, votes and status for Ordinance 20-36 and Bill 41-26 |
| `verification` | Review status, date, notes on what is confirmed, source URLs, disclaimer |
| `floorArea` (`FA-01`) | ADU limited to 75% of the principal dwelling; legacy 1,200 sq ft cap recorded as removed |
| `zones` | `R-40`, `R-60`, `R-90`, `R-200`, `RE-1`, `RE-2`, `RE-2C`: lot coverage, accessory-structure front/side/rear setbacks, height, the height- and length-based setback increases, footprint cap, `estateZone`, `verified` flag and DPS source sheet |
| `wellSeptic` (`WELL-SEPTIC-01`) | DPS Well and Septic reserve field verification in the estate zones; test and expansion cost ranges |
| `confidenceModel` | Base, adjustments, overrides and clamp range for the confidence score |
| `lotCoverage` (`COV-01`) | Coverage method and the warning margin. Checked for every structure type: ground footprint = main house / 2, plus the ADU's floor area for a detached ADU or garage conversion (an attached or basement ADU adds none). Over the zone cap is a curable `BLOCKER` (`CONDITIONAL / NEEDS VARIANCE`); a footprint at or above the lot area is a non-curable `BLOCKER`, "House footprint exceeds total lot area", listed first, verdict `RESTRICTED` |
| `setbacks` (`SB-01`, `SB-02`) | Tight-lot threshold; nonconforming garage conversion and Board of Appeals variance cost/timeline |
| `fireSuppression` (`FIRE-01`) | NFPA 13D required for detached ADUs and garage conversions; cost range; WSSC meter impact |
| `licensing` (`LIC-01`) | DHCA first: Class 3 application ($615 = $260 filing + $230 sign + $125 annual license), sign posted 30 days, DHCA preliminary inspection and stamped floor plan, then DPS building permit and WSSC plumbing permits, construction and inspections, DHCA final inspection and license. `feeBreakdown`, `dpsBuildingPermit.feeSchedule` (FY2026 per-sq-ft rates) |
| `parking` (`PARK-01`, `PARK-02`) | No space required within 1 mile of a Metrorail, Purple Line or MARC station; otherwise one, with an OZAH waiver possible; garage-conversion replacement |
| `utilities` (`UTIL-01`) | WSSC service review and System Development Charge |
| `municipalCarveOuts` (`JUR-01`) | Rockville and Gaithersburg: full carve-out (own zoning and permits). Takoma Park: partial (county zoning and DPS, city rental licensing and tree permits) |
| `ownerOccupancy` (`OWN-01`) | Owner occupancy required today; Bill 41-26 removes it once it takes effect |
| `useStandards` (`USE-01`) | One ADU per lot, no short-term rental, at most two adults, basement ceiling height |
| `projectBudget`, `timeline` | Planning ranges for design, sitework, construction by type and phase durations, with sources; marked unverified |
| `ownershipCap` (`OWN-02`) | Once Bill 41-26 takes effect, at most 2 ADUs per owner; a third is a `BLOCKER` |
| `affordabilityFeeWaiver` (`FEE-01`) | DHCA license and DPS permit fees waived for ADUs kept at or below 65% AMI for 10 years; WSSC and municipal fees not waived |
| `softCostSummary` | Planning estimates for WSSC review fees and which rule IDs count as design-level catches |

Every rule carries a `ruleId` that appears in the report, so any line of a verdict can be traced to the JSON. `src/lib/rules.ts` checks the file against a TypeScript schema with `satisfies`, so an edit that breaks the shape fails `npm run build`.

To add a jurisdiction, write a unified ruleset instead (see [Adding a jurisdiction](#adding-a-jurisdiction)); the generic engine needs no new code.

## Scanned records and OCR

The county code itself is online. The records that are hard to search are older Board of Appeals variance decisions, many of which exist only as scanned PDFs with no text layer, so `pdf-parse` returns almost nothing. The built-in demo document shows this: 14 pages, 36 selectable characters.

PermitClear handles it in three stages:

1. **Text-layer extraction** on the serverless function (`pdf-parse`), fast and cheap.
2. **Character gate:** under 100 selectable characters sets `needsLocalOCR: true`. The UI says so, the engine still runs on the structured inputs, and Gemini is skipped because there is no text to read.
3. **Offline OCR:** the bundled rulings archive was produced with Tesseract 5 on an ordinary CPU (see [README_OCR.md](README_OCR.md)). It runs offline in a batch job rather than in the serverless function because of time limits, and its output feeds back into the open dataset.

## Feedback from builders, architects and researchers

The footer's **Verify or Report a Zoning Rule** link opens an email pre-filled with the dataset version and prompts for the rule ID, what the dataset says, what it should say, and a source. Corrections are applied to the JSON, the version stamp is bumped, and `verification.lastReviewed` is updated.

## Notes

- Built with Next.js 15 (App Router), TypeScript, Tailwind CSS 4, framer-motion (client components only), lucide-react, `@google/genai` and `pdf-parse`.
- Motion respects `prefers-reduced-motion`.
- `npm audit` reports a PostCSS advisory in the copy of PostCSS that Next.js 15 bundles internally; the fix ships in Next.js 16. It affects build-time CSS processing, not the deployed app.

## License

MIT
