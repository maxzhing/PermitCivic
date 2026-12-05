import { Cloud, Cpu, Database, Download, ExternalLink, Laptop, MessageSquareWarning } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroIntro } from "@/components/HeroIntro";
import { Workbench, type CostHints, type SampleDocMeta, type ZoneGeometry } from "@/components/Workbench";
import { ModeProvider } from "@/components/ModeContext";
import { Reveal, RevealGrid, RevealItem } from "@/components/Reveal";
import { BrandMark } from "@/components/BrandMark";
import { VariancePrecedents } from "@/components/VariancePrecedents";
import { PRECEDENTS, PRECEDENTS_META } from "@/lib/precedents";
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
  { name: "Local OCR", tool: "Marker / Surya on a 64 GB, high-VRAM workstation", detail: "Layout-aware OCR turns scanned Board of Appeals filings into text. This is the step serverless cannot run." },
  { name: "Deterministic audit", tool: "moco-adu-rules.json", detail: "The engine evaluates size, lot, coverage, setbacks, sprinklers, parking, utilities and filing order." },
  { name: "Optional enrichment", tool: "gemini-3.5-flash-lite, JSON mode", detail: "Rewrites the summary and finds extra traps in the document. It cannot change a flag, fee or verdict." },
] as const;

const SCHEMA_KEYS = [
  ["floorArea", "75% of the main house, legacy 1,200 sq ft cap marked removed"],
  ["zones", "7 districts, R-40 to RE-2C: lot size, coverage, setbacks, height"],
  ["wellSeptic", "WELL-SEPTIC-01: DPS reserve field check in RE-1, RE-2, RE-2C"],
  ["fireSuppression", "NFPA 13D triggers for detached ADUs and garage conversions"],
  ["licensing", "DHCA Class 3 license fee, 30-day sign notice, DPS prerequisites"],
  ["ownershipCap", "Bill 41-26: owner occupancy removed, 2 ADUs per owner"],
  ["affordabilityFeeWaiver", "DHCA and DPS fees waived at ≤65% AMI for 10 years"],
  ["parking", "0.5 mi Metrorail / Purple Line exemption, garage replacement rule"],
  ["municipalCarveOuts", "Rockville, Gaithersburg (full), Takoma Park (licensing only)"],
  ["softCostSummary", "Typical DPS and WSSC fees, revision savings range (planning estimates)"],
  ["confidenceModel", "Base 58, evidence adjustments, statutory overrides, clamp 52–98"],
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
              <p className="inline-flex items-center rounded-full border border-warn/40 bg-[#FFFBEB] px-2.5 py-1 text-[11.5px] font-semibold text-[#B45309]">
                Illustrative composites, not case records
              </p>
              <h2 id="precedents-h" className="mt-3 text-[clamp(1.6rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.025em]">
                Board of Appeals Variance Precedents (Sample Archive)
              </h2>
              <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
                Six common ways ADU plans end up in front of the Board of Appeals, and how the variance standard treats each one.
                Open a case to see the bottleneck and the ruling, then load a similar project into the workbench to see which
                rules it trips.
              </p>
            </Reveal>
            <Reveal className="mt-8">
              <VariancePrecedents
                precedents={PRECEDENTS}
                disclaimer={PRECEDENTS_META.disclaimer}
                varianceStandard={PRECEDENTS_META.varianceStandard}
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
                Most of the county&apos;s variance history lives in scanned PDFs with no text layer. Reading them takes GPU compute
                that a free serverless host does not have, so PermitClear splits the work: fast checks in the cloud, heavy OCR on a
                local machine, and one open JSON file both sides agree on.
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
                    <div className="pt-1">
                      <h3 className="text-[15px] font-semibold">{p.name}</h3>
                      <p className="mt-0.5 font-mono text-[12px] text-muted">{p.tool}</p>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{p.detail}</p>
                    </div>
                  </RevealItem>
                ))}
              </RevealGrid>

              <Reveal>
                <div className="rounded-2xl border border-hairline bg-card">
                  <div className="flex items-center gap-2.5 border-b border-hairline px-5 py-3.5">
                    <Database className="size-4 text-muted" aria-hidden />
                    <h3 className="text-[15px] font-semibold">moco-adu-rules.json</h3>
                    <span className="ml-auto font-mono text-[11.5px] text-muted">v{RULES.datasetVersion}</span>
                  </div>
                  <dl className="divide-y divide-hairline">
                    {SCHEMA_KEYS.map(([k, v]) => (
                      <div key={k} className="grid gap-1 px-5 py-3 sm:grid-cols-[150px_1fr]">
                        <dt className="font-mono text-[12.5px] font-medium text-ink">{k}</dt>
                        <dd className="text-[13px] leading-snug text-ink-2">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="flex flex-wrap gap-2 border-t border-hairline px-5 py-4">
                    <a
                      href="/data/moco-adu-rules.json"
                      download="moco-adu-rules.json"
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-ink-2"
                    >
                      <Download className="size-4" aria-hidden /> Download dataset
                    </a>
                    <a
                      href="/data/moco-adu-rules.json"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-hairline px-3.5 text-[13px] font-medium hover:border-ink/40"
                    >
                      <ExternalLink className="size-4" aria-hidden /> Open raw JSON
                    </a>
                  </div>
                  <p className="border-t border-hairline px-5 py-3 text-[12px] leading-relaxed text-muted">
                    {RULES.ordinance}, enacted {RULES.enactedDate}, effective {RULES.effectiveDate}. Bill 41-26 enacted over veto{" "}
                    {RULES.legislativeHistory.bill41_26.vetoOverridden}. Last reviewed {RULES.verification.lastReviewed}.
                  </p>
                </div>
              </Reveal>
            </div>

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

      <footer className="border-t border-hairline bg-card/60">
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
