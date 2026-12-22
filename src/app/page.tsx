import { CheckCircle2, ChevronRight, CircleDashed, Database, FileJson, MessageSquareWarning } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroIntro } from "@/components/HeroIntro";
import { Workbench, type CostHints, type SampleDocMeta, type ZoneGeometry } from "@/components/Workbench";
import { ModeProvider } from "@/components/ModeContext";
import { Reveal, RevealGrid, RevealItem } from "@/components/Reveal";
import { BrandMark } from "@/components/BrandMark";
import { VariancePrecedents, type PrecedentView } from "@/components/VariancePrecedents";
import { PRECEDENT_FILE, PRECEDENT_RECORDS, ocrTelemetry, templateScenario } from "@/lib/precedents";
import { BENCHMARK_JURISDICTION, RULESETS, rulesetTelemetry } from "@/lib/rulesets";
import { PLACES } from "@/lib/placeIndex";
import { STATE_LAWS } from "@/lib/stateLaws";
import { CoverageMap } from "@/components/CoverageMap";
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
  { value: nf(RULESET_STATS.citedRules), label: "cited rules codified", detail: `${RULESET_STATS.jurisdictions} local codes, ${RULESET_STATS.zones} zones and ${RULESET_STATS.states} state laws. ${RULESET_STATS.unverified} open points are listed in the files.` },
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
  "Unit size against your place's limit",
  "Lot coverage, house and ADU together",
  "Setbacks for your zone and height",
  "Height limits",
  "Sprinklers, parking and the transit exemption",
  "Owner occupancy and fee waivers",
  "What state law protects",
  "Filing order and published fees",
] as const;

const PIPELINE = [
  { name: "Text-layer extraction", tool: "pdf-parse on a serverless function", detail: "Reads the PDF's text and page count." },
  { name: "Character gate", tool: "charCount < 100", detail: "Under 100 characters means the pages are images." },
  {
    name: "Offline OCR",
    tool: "Tesseract 5 (CPU) → scripts/ingest_ocr_rulings.py",
    detail: "Image-only files are read offline at 300 dpi. A script validates each record.",
  },
  { name: "Deterministic audit", tool: "src/data/rulesets/<jurisdiction>.json", detail: "Checks size, lot, coverage, setbacks, parking, occupancy and filing order." },
  { name: "Optional enrichment", tool: "gemini-3.5-flash-lite, JSON mode", detail: "Rewords the summary. It cannot change a rule, fee or verdict." },
] as const;

/** Sources in the footer, one entry per place besides the benchmark county, which lists its own. */
const SOURCE_GROUPS = [
  ...Object.values(RULESETS)
    .filter((r) => r.jurisdictionId !== BENCHMARK_JURISDICTION)
    .map((r) => ({ name: r.jurisdictionName, sources: r.sources ?? [] })),
  ...Object.values(STATE_LAWS)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((l) => ({ name: `${l.name} state law`, sources: l.sources })),
];
const LOCAL_COUNT = PLACES.filter((p) => p.kind === "LOCAL").length;
const STATE_COUNT = PLACES.filter((p) => p.kind === "STATE").length;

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
  ["askAgency", "Rules the code sets but the file does not hold; shown as questions, never as passed"],
  ["sources", "Named links behind every rule"],
  ["extensions", "Data only one place needs, e.g. the Montgomery County benchmark block"],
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
            locals={LOCAL_COUNT}
            states={STATE_COUNT}
            workbench={
              <Workbench
                places={PLACES}
                sampleDocs={sampleDocs}
                zoneGeometry={zoneGeometry}
                legacyGarageSetbackFt={RULES.setbacks.garageConversion.typicalLegacySetbackFt}
                costHints={costHints}
              />
            }
          />
        </section>

        {/* Coverage ---------------------------------------------------------------- */}
        <section className="border-t border-hairline bg-card/60" aria-labelledby="coverage-h">
          <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
            <Reveal className="max-w-[760px]">
              <h2 id="coverage-h" className="text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                {LOCAL_COUNT} local codes and {STATE_COUNT} state laws
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">Pick a state to see what you can check there.</p>
            </Reveal>
            <Reveal className="mt-10">
              <CoverageMap places={PLACES} />
            </Reveal>
          </div>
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
                {OCR.rulings} published decisions, {OCR.belowGate} read by software from scans. Each quote links to the Board&apos;s PDF. Check
                the PDF before relying on one.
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
                The zoning code sets the limits. A survey, a design and the permit office&apos;s review decide what fits.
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
                <h3 className="text-[16px] font-semibold">Needs your survey, a designer and the permit office</h3>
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
                Each place has one open JSON file of rules that anyone can read, check and correct.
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
                    <h3 className="text-[15px] font-semibold">One schema for every local code</h3>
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
                  <ul className="grid gap-x-4 border-t border-hairline px-5 py-3 text-[12.5px] sm:grid-cols-2" aria-label="Data files">
                    {PLACES.map((p) => (
                      <li key={p.id}>
                        <a href={p.kind === "LOCAL" ? `/data/rulesets/${p.id}.json` : p.dataUrl} target="_blank" rel="noreferrer" className="flex min-h-8 items-center gap-1.5 text-ink-2 underline decoration-hairline underline-offset-[3px] hover:text-ink hover:decoration-ink">
                          <FileJson className="size-3.5 shrink-0 text-muted" aria-hidden />
                          {p.label}
                          {p.kind === "STATE" ? " (state)" : ""}
                        </a>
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
                    Adding a city means writing one JSON file. Paste it here to check it.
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
              <p className="font-medium text-ink">Do you build, design or study ADUs?</p>
              <p className="mt-1 leading-relaxed">
                Seen a rule, fee or citation that is wrong? Tell us.
              </p>
              <a
                href={FEEDBACK_HREF}
                className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-ink/80 bg-card px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-ink hover:text-white"
              >
                <MessageSquareWarning className="size-4" aria-hidden />
                Verify or Report a Zoning Rule
              </a>
              <p className="mt-3 text-[12.5px] text-muted">
                Maintained by an independent developer, not by any government. Contact:{" "}
                <a href={`mailto:${FEEDBACK_EMAIL}`} className="font-medium text-ink underline decoration-hairline underline-offset-[3px] hover:decoration-ink">
                  {FEEDBACK_EMAIL}
                </a>
                . Montgomery County rules last reviewed {RULES.verification.lastReviewed}.
              </p>
            </div>
          </div>
          <div>
            <h2 className="font-semibold text-ink">Sources</h2>
            <h3 className="mt-2 text-muted">Montgomery County</h3>
            <ul className="mt-2 grid gap-1.5">
              {RULES.verification.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-[3px] hover:decoration-ink">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-4 divide-y divide-hairline border-y border-hairline">
              {SOURCE_GROUPS.map((g) => (
                <details key={g.name} className="group">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 py-1.5 text-ink [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="size-3.5 text-muted transition-transform duration-150 group-open:rotate-90" aria-hidden />
                    {g.name}
                    <span className="ml-auto text-[12px] text-muted">
                      {g.sources.length} {g.sources.length === 1 ? "source" : "sources"}
                    </span>
                  </summary>
                  <ul className="grid gap-1.5 pb-3 pl-[22px]">
                    {g.sources.map((s) => (
                      <li key={s.url}>
                        <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-[3px] hover:decoration-ink">
                          {s.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </div>
        </div>
      </footer>
    </div>
    </ModeProvider>
  );
}
