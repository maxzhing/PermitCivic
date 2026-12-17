import { CheckCircle2, CircleDashed, Database, Download, ExternalLink, MessageSquareWarning } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroIntro } from "@/components/HeroIntro";
import { Workbench, type CostHints, type SampleDocMeta, type ZoneGeometry } from "@/components/Workbench";
import { ModeProvider } from "@/components/ModeContext";
import { Reveal, RevealGrid, RevealItem } from "@/components/Reveal";
import { BrandMark } from "@/components/BrandMark";
import { VariancePrecedents, type PrecedentView } from "@/components/VariancePrecedents";
import { PRECEDENT_FILE, PRECEDENT_RECORDS, ocrTelemetry, templateScenario } from "@/lib/precedents";
import { RULESETS, rulesetTelemetry } from "@/lib/rulesets";
import { GENERIC_VIEWS, JURISDICTION_OPTIONS } from "@/lib/genericView";
import { SchemaValidator } from "@/components/SchemaValidator";
import { RULES } from "@/lib/rules";
import { SCREEN_LIMITS } from "@/lib/limits";
import { SAMPLE_DOCS } from "@/lib/sampleDocs";
import { ZONES } from "@/lib/types";

// Computed once at build time. Only these small props reach the client; the ruleset and
// sample texts stay on the server.
const sampleDocs: SampleDocMeta[] = SAMPLE_DOCS.map((d) => ({
  id: d.id,
  shortLabel: d.shortLabel,
  title: d.title,
  issuer: d.issuer,
  pageCount: d.pageCount,
  charCount: d.text.replace(/\s+/g, "").length,
}));

const zoneGeometry = Object.fromEntries(
  ZONES.map((z) => [
    z,
    {
      side: RULES.zones[z].detachedAdu.sideSetbackFt,
      rear: RULES.zones[z].detachedAdu.rearSetbackFt,
      minLot: RULES.zones[z].minLotSizeSqFt,
      maxCoverage: RULES.zones[z].maxLotCoveragePct,
      maxHeight: RULES.zones[z].detachedAdu.maxHeightFt,
      estate: RULES.zones[z].estateZone,
      growsWithHeight: RULES.zones[z].detachedAdu.heightSetbackIncrease !== null,
    },
  ]),
) as ZoneGeometry;

const precedentViews: PrecedentView[] = PRECEDENT_RECORDS.map((record) => ({ record, load: templateScenario(record) }));
const OCR = ocrTelemetry();
const RULESET_STATS = rulesetTelemetry();
const nf = (n: number) => n.toLocaleString("en-US");
const TELEMETRY = [
  { value: nf(RULESET_STATS.citedRules), label: "cited rules codified", detail: `${RULESET_STATS.jurisdictions} jurisdictions · ${RULESET_STATS.zones} zones · ${RULESET_STATS.unverified} values flagged unverified` },
  { value: nf(OCR.rulings), label: "Board rulings compiled", detail: `${OCR.rejected} rejected by the extractor · ${OCR.humanVerified} human-verified so far` },
  { value: nf(OCR.scannedPagesOcrd), label: "scanned pages OCR'd", detail: `of ${nf(OCR.pagesProcessed)} pages processed in total` },
  { value: `${OCR.belowGate} / ${OCR.aboveGate}`, label: `files below / above the ${OCR.gateChars}-char gate`, detail: "below the gate: image-only PDFs sent to OCR; above: read from the text layer" },
] as const;

const usd = (n: number) => "$" + n.toLocaleString("en-US");
const costHints: CostHints = {
  affordable: `-${usd(RULES.licensing.dhcaClass3.feeUsd)} DHCA + DPS fees waived`,
  sprinklers: `+${usd(RULES.fireSuppression.estimatedCostUsd.low)}–${usd(RULES.fireSuppression.estimatedCostUsd.high)} est. install`,
  transit: `-${RULES.parking.requiredSpacesOutsideTransitArea} required parking space (PARK-01)`,
};

// "Verify or Report a Zoning Rule" opens a pre-filled email to the maintainer inbox.
// NEXT_PUBLIC_FEEDBACK_EMAIL in Vercel overrides the address.
const FEEDBACK_EMAIL = process.env.NEXT_PUBLIC_FEEDBACK_EMAIL?.trim() || "civicpermit@gmail.com";
const FEEDBACK_HREF = `mailto:${encodeURIComponent(FEEDBACK_EMAIL).replace("%40", "@")}?${new URLSearchParams({
  subject: `PermitClear rule report (dataset v${RULES.datasetVersion})`,
  body: [
    "Rule ID (e.g. SB-01, FEE-01):",
    "What the dataset says:",
    "What it should say:",
    "Source (code section, permit record or agency guidance):",
    "Your role (builder, architect, homeowner, researcher, agency staff):",
  ].join("\n\n"),
})
  .toString()
  .replace(/\+/g, "%20")}`;

const CHECKS = [
  "ADU size against the 75% limit",
  "Lot coverage for the house and the ADU together",
  "Accessory-structure setbacks for your zone, increased for height and wall length",
  "Accessory-structure height and footprint caps",
  "Sprinklers, parking and the transit exemption",
  "Owner occupancy, the per-owner cap and the affordable fee waiver",
  "Who has jurisdiction: county, Rockville, Gaithersburg or Takoma Park",
  "The filing order across DHCA, DPS and WSSC, with published fees",
] as const;

const PIPELINE = [
  { name: "Text-layer extraction", tool: "pdf-parse on a serverless function", detail: "Reads the PDF's embedded text and page count in under a second." },
  { name: "Character gate", tool: "charCount < 100", detail: "Fewer than 100 selectable characters means the pages are images: the file is flagged needsLocalOCR." },
  {
    name: "Offline OCR",
    tool: "Tesseract 5 (CPU) → scripts/ingest_ocr_rulings.py",
    detail: "Image-only filings are OCR'd offline. The current archive was read with Tesseract 5 at 300 dpi on an ordinary computer; the ingest script validates every record and logs rejects.",
  },
  { name: "Deterministic audit", tool: "src/data/rulesets/<jurisdiction>.json", detail: "One schema-validated ruleset per jurisdiction. The engine evaluates size, lot, coverage, setbacks, access, parking, occupancy and filing order." },
  { name: "Optional enrichment", tool: "gemini-3.5-flash-lite, JSON mode", detail: "Rewrites the summary and finds extra traps in the document. It cannot change a flag, fee or verdict." },
] as const;

const SCHEMA_KEYS = [
  ["ordinance", "Code, enacted, effective and last-reviewed dates, source URLs"],
  ["verification", "Status, notes, and the path of every value not yet read in the primary text"],
  ["zones", "Per zone: minimum lot, coverage, setbacks, height, permission, citation"],
  ["floorAreaRules", "Size cap as % of the house, optional hard cap, which unit types it binds"],
  ["accessoryBuilding", "Footprint, stories and access rules for a separate building"],
  ["fireSuppression", "Sprinkler triggers and cost range, or null"],
  ["parking", "Spaces required and transit exemption radius"],
  ["licensingAndSequence", "Ordered agency steps with waits and fees; owner occupancy; per-owner cap"],
  ["affordabilityWaiver", "Fee waiver for income-restricted units, or null"],
  ["municipalCarveOuts", "Towns that run their own rules"],
  ["extensions", "Jurisdiction-only data, e.g. the Montgomery County benchmark block"],
] as const;

export default function Home() {
  return (
    <ModeProvider>
    <div id="top" className="relative">
      <div aria-hidden className="blueprint blueprint-fade pointer-events-none absolute inset-x-0 top-0 h-[1100px]" />
      <SiteHeader ordinancePill="ZTA 26-06 • Oct 2026" />

      <main className="relative">
        <section className="mx-auto max-w-[1200px] px-5 pb-20 pt-12 sm:px-8 sm:pt-16">
          <HeroIntro
            workbench={
              <Workbench
                rulesets={GENERIC_VIEWS}
                jurisdictions={JURISDICTION_OPTIONS}
                sampleDocs={sampleDocs}
                zoneGeometry={zoneGeometry}
                legacyGarageSetbackFt={RULES.setbacks.garageConversion.typicalLegacySetbackFt}
                costHints={costHints}
              />
            }
          />
        </section>

        {/* Variance precedents ---------------------------------------------------- */}
        <section className="border-t border-hairline" aria-labelledby="precedents-h">
          <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
            <Reveal className="max-w-[760px]">
              <p className="inline-flex items-center rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-[11.5px] font-semibold text-[#3730A3]">
                {OCR.rulings} machine-extracted rulings · {OCR.templates} labeled templates · {OCR.humanVerified} human-verified
              </p>
              <h2 id="precedents-h" className="mt-3 text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                Montgomery County Board of Appeals Variance Rulings
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
                {OCR.rulings} variance decisions from the Board&apos;s published opinions, {OCR.belowGate} of them scanned images run
                through OCR. Each holding is quoted verbatim from the extracted text and links back to the Board&apos;s PDF, which
                remains the authority. Templates are marked as such and exist only to load a typical project into the workbench.
              </p>
            </Reveal>
            <Reveal className="mt-8">
              <VariancePrecedents
                precedents={precedentViews}
                disclaimer={PRECEDENT_FILE.disclaimer}
                varianceStandard={PRECEDENT_FILE.varianceStandard}
                sourceUrl={PRECEDENT_FILE.source.url}
              />
            </Reveal>
          </div>
        </section>

        {/* What a screen can and cannot do ------------------------------------- */}
        <section className="border-t border-hairline bg-card/60" aria-labelledby="why-h">
          <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
            <Reveal className="max-w-[760px]">
              <h2 id="why-h" className="text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                What the screen checks, and what it leaves to people
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
                Every lot is different. The zoning code sets the outer limits; the survey, the design and the county&apos;s review
                decide what actually fits. PermitClear covers the first part so you know whether the second is worth paying for.
              </p>
            </Reveal>
            <RevealGrid className="mt-10 grid gap-4 md:grid-cols-2">
              <RevealItem className="rounded-2xl border border-hairline bg-card p-5 sm:p-6">
                <h3 className="text-[16px] font-semibold">Checks against the code, with citations</h3>
                <ul className="mt-3 grid gap-2 text-[14px] leading-relaxed text-ink-2">
                  {CHECKS.map((c) => (
                    <li key={c} className="flex gap-2.5">
                      <CheckCircle2 className="mt-[3px] size-4 shrink-0 text-pass" aria-hidden />
                      {c}
                    </li>
                  ))}
                </ul>
              </RevealItem>
              <RevealItem className="rounded-2xl border border-hairline bg-card p-5 sm:p-6">
                <h3 className="text-[16px] font-semibold">Needs your survey, a designer and the county</h3>
                <ul className="mt-3 grid gap-2 text-[14px] leading-relaxed text-ink-2">
                  {SCREEN_LIMITS.map((c) => (
                    <li key={c} className="flex gap-2.5">
                      <CircleDashed className="mt-[3px] size-4 shrink-0 text-muted" aria-hidden />
                      {c}
                    </li>
                  ))}
                </ul>
              </RevealItem>
            </RevealGrid>
          </div>
        </section>

        {/* Architecture ----------------------------------------------------------- */}
        <section className="border-t border-hairline" aria-labelledby="arch-h">
          <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
            <Reveal className="max-w-[720px]">
              <h2 id="arch-h" className="text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                For contributors: how the dataset is built
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
                The rules live in one open, schema-validated JSON file per jurisdiction, so anyone can read, check and correct them.
                Many Board of Appeals opinions are posted as scanned images, so those are read with OCR offline and published as
                open records that link back to the Board&apos;s PDFs.
              </p>
            </Reveal>

            <div className="mt-10 grid gap-8 lg:grid-cols-[1.35fr_1fr]">
              <RevealGrid as="ol" className="grid">
                {PIPELINE.map((p, i) => (
                  <RevealItem as="li" key={p.name} className="relative grid grid-cols-[36px_1fr] gap-4 pb-6 last:pb-0">
                    {i < PIPELINE.length - 1 ? (
                      <span aria-hidden className="absolute bottom-0 left-[17.5px] top-9 w-px bg-hairline" />
                    ) : null}
                    <span
                      className={`relative grid size-9 place-items-center rounded-full border font-mono text-[12px] font-semibold ${
                        i === 2 ? "border-warn bg-[#FFFBEB] text-[#B45309]" : "border-ink/80 bg-card text-ink"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 pt-1">
                      <h3 className="text-[15px] font-semibold">{p.name}</h3>
                      <p className="mt-0.5 font-mono text-[12px] text-muted [overflow-wrap:anywhere]">{p.tool}</p>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{p.detail}</p>
                    </div>
                  </RevealItem>
                ))}
              </RevealGrid>

              <Reveal>
                <div className="rounded-2xl border border-hairline bg-card">
                  <div className="flex items-center gap-2.5 border-b border-hairline px-5 py-3.5">
                    <Database className="size-4 text-muted" aria-hidden />
                    <h3 className="text-[15px] font-semibold">Unified ruleset schema v1</h3>
                    <a href="/schemas/ruleset.schema.json" target="_blank" rel="noreferrer" className="ml-auto font-mono text-[11.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
                      ruleset.schema.json
                    </a>
                  </div>
                  <dl className="divide-y divide-hairline">
                    {SCHEMA_KEYS.map(([k, v]) => (
                      <div key={k} className="grid gap-1 px-5 py-2.5 sm:grid-cols-[170px_1fr]">
                        <dt className="font-mono text-[12.5px] font-medium text-ink">{k}</dt>
                        <dd className="text-[13px] leading-snug text-ink-2">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <ul className="divide-y divide-hairline border-t border-hairline">
                    {Object.values(RULESETS).map((r) => (
                      <li key={r.jurisdictionId} className="flex flex-wrap items-center gap-2 px-5 py-3">
                        <span className="min-w-0">
                          <span className="block font-mono text-[12.5px] font-medium text-ink">{r.jurisdictionId}.json</span>
                          <span className="block text-[12px] text-muted">
                            v{r.rulesetVersion} · {Object.keys(r.zones).length} zones · {r.verification.status.replace(/_/g, " ").toLowerCase()}
                          </span>
                        </span>
                        <span className="ml-auto flex gap-1.5">
                          <a
                            href={`/data/rulesets/${r.jurisdictionId}.json`}
                            download={`${r.jurisdictionId}.json`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-2.5 text-[12.5px] font-medium text-white hover:bg-ink-2"
                          >
                            <Download className="size-3.5" aria-hidden /> Download
                          </a>
                          <a
                            href={`/data/rulesets/${r.jurisdictionId}.json`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2.5 text-[12.5px] font-medium hover:border-ink/40"
                          >
                            <ExternalLink className="size-3.5" aria-hidden /> Raw
                          </a>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            </div>

            <Reveal className="mt-14">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 id="telemetry-h" className="text-[18px] font-semibold tracking-[-0.01em]">
                  Live compiler telemetry
                </h3>
                <p className="text-[12.5px] text-muted">Counted from the bundled ruleset and precedent files at build time.</p>
              </div>
              <dl aria-labelledby="telemetry-h" className="mt-4 grid gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline sm:grid-cols-2 lg:grid-cols-4" data-testid="telemetry">
                {TELEMETRY.map((t) => (
                  <div key={t.label} className="bg-card px-5 py-4">
                    <dt className="text-[12.5px] font-medium text-ink-2">{t.label}</dt>
                    <dd className="mt-1 font-mono text-[26px] font-semibold leading-none tabular text-ink">{t.value}</dd>
                    <dd className="mt-2 text-[12px] leading-snug text-muted">{t.detail}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                OCR engines recorded in the archive: {OCR.engines.join("; ")}.
              </p>
            </Reveal>

            <Reveal className="mt-10">
              <div className="grid gap-6 rounded-2xl border border-hairline bg-card p-5 sm:p-6 lg:grid-cols-[1fr_1.6fr]">
                <div>
                  <h3 id="validator-h" className="text-[18px] font-semibold tracking-[-0.01em]">
                    Validate a ruleset in your browser
                  </h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
                    Adding a city means writing one JSON file. Paste it here to check it against schema v1, the same check that
                    fails the build when a bundled ruleset is malformed. Load an example to see a passing file, then break a field to
                    see the error path.
                  </p>
                </div>
                <SchemaValidator />
              </div>
            </Reveal>

          </div>
        </section>
      </main>

      <footer data-print="hide" className="border-t border-hairline bg-card/60">
        <div className="mx-auto grid max-w-[1200px] gap-8 px-5 py-12 text-[13px] text-ink-2 sm:px-8 md:grid-cols-[1fr_1.2fr]">
          <div>
            <div className="flex items-center gap-2.5 text-ink">
              <BrandMark className="size-6" />
              <span className="font-semibold">PermitClear</span>
            </div>
            <p className="mt-3 max-w-[52ch] leading-relaxed">{RULES.verification.disclaimer}</p>
            <p className="mt-3 text-muted">Open source under the MIT license. Dataset contributions welcome.</p>
            <div className="mt-6 rounded-xl border border-hairline bg-canvas/70 p-4">
              <p className="font-medium text-ink">Build, design or study ADUs in Montgomery County?</p>
              <p className="mt-1 leading-relaxed">
                If a rule, fee or citation here does not match what you see at the permit counter, tell us. Each report is checked
                against the code before the dataset changes.
              </p>
              <a
                href={FEEDBACK_HREF}
                className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-ink/80 bg-card px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-ink hover:text-white"
              >
                <MessageSquareWarning className="size-4" aria-hidden />
                Verify or Report a Zoning Rule
              </a>
              <p className="mt-3 text-[12.5px] text-muted">
                Maintained by an independent developer, not by Montgomery County or D.C. Contact:{" "}
                <a href={`mailto:${FEEDBACK_EMAIL}`} className="font-medium text-ink underline decoration-hairline underline-offset-[3px] hover:decoration-ink">
                  {FEEDBACK_EMAIL}
                </a>
                . Montgomery County rules last reviewed {RULES.verification.lastReviewed}.
              </p>
            </div>
          </div>
          <div>
            <h2 className="font-semibold text-ink">Sources</h2>
            <ul className="mt-2 grid gap-1.5">
              {RULES.verification.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-[3px] hover:decoration-ink">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </footer>
    </div>
    </ModeProvider>
  );
}
