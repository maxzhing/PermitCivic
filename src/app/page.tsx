import { Cloud, Cpu, Database, Download, ExternalLink, Laptop, MessageSquareWarning } from "lucide-react";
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

// "Verify or Report a Zoning Rule": set NEXT_PUBLIC_FEEDBACK_EMAIL in Vercel to route reports to a maintainer inbox.
// Without it, the link still opens a pre-filled email with the recipient left blank.
const FEEDBACK_EMAIL = process.env.NEXT_PUBLIC_FEEDBACK_EMAIL?.trim() ?? "";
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

const COMPARISONS = [
  {
    title: "They quote the law that was repealed",
    chatbot: "Detached ADUs in Montgomery County are capped at 1,200 square feet.",
    rule: `"maxPercentOfPrimaryDwelling": ${RULES.floorArea.maxPercentOfPrimaryDwelling},\n"legacyCapRemoved": ${RULES.floorArea.legacyCapRemoved}`,
    body: "Language models learned the ZTA 19-01 limits. PermitClear reads a ruleset stamped with its ordinance and effective date, so an outdated cap cannot slip into a verdict.",
  },
  {
    title: "They answer fluently, without a citation",
    chatbot: "You should be fine as long as you meet setbacks.",
    rule: `"rearSetbackFt": ${RULES.zones["R-60"].detachedAdu.rearSetbackFt},\n"citation": "§ 59.3.3.3.A.2.d"`,
    body: "Every PASS, WARNING and BLOCKER names the code section it comes from, so you can hand the audit to an inspector and they can check each line.",
  },
  {
    title: "They miss the order of operations",
    chatbot: "Start by applying for your building permit with DPS.",
    rule: `"sequence": "${RULES.licensing.sequence}",\n"yardSignNotice": { "days": ${RULES.licensing.yardSignNotice.days} }`,
    body: "DPS returns ADU applications filed before the DHCA license and 30-day sign notice. A chatbot that gets the sequence wrong costs you a month.",
  },
] as const;

const PIPELINE = [
  { name: "Text-layer extraction", tool: "pdf-parse on a serverless function", detail: "Reads the PDF's embedded text and page count in under a second." },
  { name: "Character gate", tool: "charCount < 100", detail: "Fewer than 100 selectable characters means the pages are images: the file is flagged needsLocalOCR." },
  {
    name: "Offline OCR",
    tool: "Marker (GPU) or Tesseract (CPU) → scripts/ingest_ocr_rulings.py",
    detail: "Image-only filings are OCR'd off the serverless host. The current archive was read with Tesseract 5 at 300 dpi; the ingest script validates every record and logs rejects.",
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

type Tone = "bad" | "warn" | "good";
const COMPUTE_TIERS = [
  { name: "Free Serverless Cloud", host: "Vercel function", Icon: Cloud },
  { name: "8 GB Unified Memory Laptop", host: "Consumer notebook", Icon: Laptop },
  { name: "Dedicated Local OCR Node", host: "64 GB RAM + high-VRAM GPU", Icon: Cpu },
] as const;
const COMPUTE_ROWS: { label: string; cells: [string, Tone][] }[] = [
  {
    label: "Text-layer PDFs",
    cells: [
      ["~0.5 s extraction, 0 MB local VRAM", "good"],
      ["Fast; a few seconds per file", "good"],
      ["Fast; same text-layer path", "good"],
    ],
  },
  {
    label: "Scanned image PDFs (charCount < 100)",
    cells: [
      ["Fails: no text layer to read, no GPU to OCR it. Flagged needsLocalOCR.", "bad"],
      ["Runs small files, slowly", "warn"],
      ["Runs: the step this node exists for", "good"],
    ],
  },
  {
    label: "Marker / Surya + table extraction on 50+ page rulings",
    cells: [
      ["Not possible within function memory and time limits", "bad"],
      ["Swaps to disk and stalls once model weights and page images outgrow memory", "bad"],
      ["Batch-processes thousands of scanned variance PDFs and plat tables offline", "good"],
    ],
  },
  {
    label: "Output & cost",
    cells: [
      ["Live checks for typed PDFs; free tier", "warn"],
      ["Spot checks only; not a pipeline", "warn"],
      ["Open JSON for the dataset, at zero recurring API cost", "good"],
    ],
  },
];
const TONE_CLS: Record<Tone, string> = {
  bad: "bg-block",
  warn: "bg-warn",
  good: "bg-pass",
};
const TONE_LABEL: Record<Tone, string> = { bad: "Fails", warn: "Limited", good: "Works" };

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

        {/* Why chatbots fail ---------------------------------------------------- */}
        <section className="border-t border-hairline bg-card/60" aria-labelledby="why-h">
          <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
            <Reveal className="max-w-[720px]">
              <h2 id="why-h" className="text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                Why general chatbots fail vs. deterministic rules
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
                Zoning is a lookup, not a guess. When the answer decides whether you spend $40,000 on plans, it should come from a
                ruleset you can read.
              </p>
            </Reveal>
            <RevealGrid className="mt-10 grid gap-4 md:grid-cols-3">
              {COMPARISONS.map((c) => (
                <RevealItem key={c.title} className="flex flex-col rounded-2xl border border-hairline bg-card p-5">
                  <h3 className="text-[16px] font-semibold leading-snug">{c.title}</h3>
                  <figure className="mt-4 rounded-lg border border-block/20 bg-[#FFF1F2]/60 px-3 py-2.5">
                    <figcaption className="text-[11.5px] font-medium text-[#BE123C]">Typical chatbot answer</figcaption>
                    <blockquote className="mt-1 text-[13.5px] text-ink-2 line-through decoration-block/40">{c.chatbot}</blockquote>
                  </figure>
                  <figure className="mt-2 rounded-lg border border-pass/25 bg-[#ECFDF5]/60 px-3 py-2.5">
                    <figcaption className="text-[11.5px] font-medium text-[#047857]">What the dataset says</figcaption>
                    <pre className="mt-1 whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-ink">{c.rule}</pre>
                  </figure>
                  <p className="mt-4 text-[13.5px] leading-relaxed text-ink-2">{c.body}</p>
                </RevealItem>
              ))}
            </RevealGrid>
          </div>
        </section>

        {/* Architecture ----------------------------------------------------------- */}
        <section className="border-t border-hairline" aria-labelledby="arch-h">
          <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
            <Reveal className="max-w-[720px]">
              <h2 id="arch-h" className="text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                Open dataset & local OCR bottleneck architecture
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
                Most of the county&apos;s variance history lives in scanned PDFs with no text layer. Reading them takes OCR compute
                that a free serverless host does not have, so the compiler splits the work: fast checks in the cloud, OCR offline,
                and one schema-validated JSON file per jurisdiction that both sides agree on.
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

            <Reveal className="mt-14">
              <h3 id="compute-h" className="text-[18px] font-semibold tracking-[-0.01em]">
                Where the OCR bottleneck can run
              </h3>
              <p className="mt-1 max-w-[720px] text-[14px] leading-relaxed text-ink-2">
                The same Board of Appeals archive on three kinds of hardware. Only the dedicated node can turn the scanned backlog
                into open data.
              </p>
              <div className="relative mt-5 overflow-x-auto rounded-2xl border border-hairline bg-card">
                <table aria-labelledby="compute-h" className="w-full min-w-[760px] border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-hairline">
                      <th scope="col" className="w-[22%] px-5 py-4 align-bottom text-[12px] font-medium uppercase tracking-[0.04em] text-muted">
                        Workload
                      </th>
                      {COMPUTE_TIERS.map(({ name, host, Icon }, i) => (
                        <th
                          key={name}
                          scope="col"
                          className={`w-[26%] px-5 py-4 align-bottom ${i === 2 ? "bg-[#ECFDF5]/70" : ""}`}
                        >
                          <span className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
                            <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                            {name}
                          </span>
                          <span className="mt-0.5 block font-mono text-[11.5px] font-normal text-muted">{host}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {COMPUTE_ROWS.map((row) => (
                      <tr key={row.label}>
                        <th scope="row" className="px-5 py-3.5 align-top text-[13px] font-medium text-ink">
                          {row.label.split(/(\(charCount < 100\))/).map((part, i) =>
                            i % 2 ? (
                              <span key={i} className="whitespace-nowrap font-mono text-[12px] font-normal text-ink-2">
                                {part}
                              </span>
                            ) : (
                              part
                            ),
                          )}
                        </th>
                        {row.cells.map(([text, tone], i) => (
                          <td key={i} className={`px-5 py-3.5 align-top leading-snug text-ink-2 ${i === 2 ? "bg-[#ECFDF5]/70" : ""}`}>
                            <span className="flex items-start gap-2">
                              <span aria-hidden className={`mt-[7px] size-1.5 shrink-0 rounded-full ${TONE_CLS[tone]}`} />
                              <span>
                                <span className="sr-only">{TONE_LABEL[tone]}: </span>
                                {text}
                              </span>
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
