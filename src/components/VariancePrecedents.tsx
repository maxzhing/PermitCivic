"use client";

import { useDeferredValue, useId, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { ArrowUpRight, ChevronDown, FileSearch, Gavel, Play, ScanLine, Search, X } from "lucide-react";
import { EASE_OUT, PRESS } from "@/lib/motion";
import type { BottleneckTag, PrecedentOutcome, PrecedentRecord } from "@/types/precedent";
import type { Scenario } from "@/lib/scenario";
import { provenanceLabel, type ProvenanceTone } from "@/lib/provenance";
import { useMode } from "./ModeContext";

type Source = "ocr" | "all";
type Filter = "any" | "approved" | "denied" | BottleneckTag | "adu";

const FILTERS: { id: Filter; label: string; match: (p: PrecedentRecord) => boolean }[] = [
  { id: "any", label: "Any", match: () => true },
  { id: "approved", label: "Approved", match: (p) => p.outcome === "Approved" || p.outcome === "Approved with Conditions" },
  { id: "denied", label: "Denied / dismissed", match: (p) => p.outcome === "Denied" || p.outcome === "Dismissed" },
  { id: "Setback", label: "Setback", match: (p) => p.bottleneckTags.includes("Setback") },
  { id: "Lot Coverage", label: "Lot coverage", match: (p) => p.bottleneckTags.includes("Lot Coverage") },
  { id: "Septic", label: "Septic / well", match: (p) => p.bottleneckTags.includes("Septic") || p.bottleneckTags.includes("Well") },
  { id: "adu", label: "Mentions ADU", match: (p) => p.mentionsAdu },
];

const OUTCOME: Record<PrecedentOutcome, string> = {
  Approved: "bg-pass/10 text-[#047857] ring-pass/25",
  "Approved with Conditions": "bg-pass/10 text-[#047857] ring-pass/25",
  Denied: "bg-block/10 text-[#BE123C] ring-block/25",
  Dismissed: "bg-[#475569]/10 text-[#334155] ring-[#475569]/25",
};

const PAGE = 10;

/** Text a search looks through: case number, zone, outcome, date, tags, summary, holding and cited sections. */
const haystack = (p: PrecedentRecord) =>
  [p.caseNumber, p.zone ?? "", p.outcome, p.decisionDate ?? "", p.bottleneckTags.join(" "), p.mentionsAdu ? "adu accessory dwelling" : "", p.summary, p.verbatimHolding ?? "", p.citations.join(" "), p.illustrative?.title ?? ""]
    .join(" ")
    .toLowerCase();

/** Every word must appear somewhere in the record. */
const matchesQuery = (p: PrecedentRecord, q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const h = haystack(p);
  return words.every((w) => h.includes(w));
};
/** Keep zone names like "R-60" on one line. */
const nb = (s: string) => s.replace(/\b(R|RE|RC|CRT)-(\d+)/g, "$1‑$2");
const dateText = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export interface PrecedentView {
  record: PrecedentRecord;
  /** Workbench scenario for templates; null for real rulings. */
  load: { scenario: Scenario; docId: string; goal: string } | null;
}

const TONE: Record<ProvenanceTone, string> = {
  ocr: "bg-[#EEF2FF] text-[#3730A3] ring-[#C7D2FE]",
  text: "bg-canvas text-ink-2 ring-hairline",
  template: "bg-warn/10 text-[#B45309] ring-warn/30",
  verified: "bg-pass/10 text-[#047857] ring-pass/25",
};

export function VariancePrecedents({
  precedents,
  disclaimer,
  varianceStandard,
  sourceUrl,
}: {
  precedents: PrecedentView[];
  disclaimer: string;
  varianceStandard: { citation: string; summary: string };
  sourceUrl: string;
}) {
  const [source, setSource] = useState<Source>("ocr");
  const [filter, setFilter] = useState<Filter>("any");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim());
  const { loadScenario } = useMode();
  const ids = useId();

  const isTemplate = (p: PrecedentView) => p.record.status === "template-awaiting-ocr";
  // "All" lists the labeled templates first, so switching to it visibly adds them.
  const pool = source === "ocr" ? precedents.filter((p) => !isTemplate(p)) : [...precedents.filter(isTemplate), ...precedents.filter((p) => !isTemplate(p))];
  const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[0]!;
  const searched = pool.filter((p) => matchesQuery(p.record, q));
  const visible = searched.filter((p) => active.match(p.record));
  const ocrCount = precedents.filter((p) => p.record.status !== "template-awaiting-ocr").length;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Which records" className="inline-flex rounded-lg border border-hairline bg-canvas/70 p-1">
          {(
            [
              ["ocr", "OCR-Extracted Rulings", ocrCount],
              ["all", "All", precedents.length],
            ] as const
          ).map(([id, label, n]) => {
            const on = source === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setSource(id);
                  setShown(PAGE);
                }}
                className={`relative isolate inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors ${on ? "text-ink" : "text-muted hover:text-ink"}`}
              >
                {on ? (
                  <motion.span
                    layoutId="precedentSourceThumb"
                    aria-hidden
                    className="absolute inset-0 -z-10 rounded-md bg-white shadow-[0_0_0_1px_#E2E8F0,0_1px_2px_rgba(15,23,42,0.06)]"
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                ) : null}
                {id === "ocr" ? <ScanLine className="size-3.5" aria-hidden /> : null}
                {label}
                <span className="font-mono text-[11px] tabular text-muted">{n}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[12.5px] text-muted sm:ml-auto" aria-live="polite">
          {Math.min(shown, visible.length)} of {visible.length} shown
        </p>
      </div>

      <div className="relative mt-3 max-w-[560px]">
        <label htmlFor={`${ids}-q`} className="sr-only">
          Search rulings
        </label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id={`${ids}-q`}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
          placeholder="Search by case number, zone, words in the ruling or code section, e.g. R-60 garage setback"
          className="h-10 w-full rounded-lg border border-hairline bg-white pl-9 pr-9 text-[13.5px] text-ink outline-none placeholder:text-[#94A3B8] focus:border-ink"
          data-testid="precedent-search"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink"
            aria-label="Clear search"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>

      <LayoutGroup id="precedent-filters">
        <div role="radiogroup" aria-label="Filter rulings" className="mt-3 flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const on = f.id === filter;
            const count = searched.filter((p) => f.match(p.record)).length;
            return (
              <motion.button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setFilter(f.id);
                  setShown(PAGE);
                }}
                {...PRESS}
                className={`relative isolate inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${on ? "text-white" : "text-ink-2 hover:text-ink"}`}
              >
                {on ? (
                  <motion.span
                    layoutId="precedentFilterPill"
                    className="absolute inset-0 -z-10 rounded-full bg-ink"
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                ) : (
                  <span className="absolute inset-0 -z-10 rounded-full border border-hairline bg-card" />
                )}
                {f.label}
                <span className={`font-mono text-[11px] tabular ${on ? "text-white/70" : "text-muted"}`}>{count}</span>
              </motion.button>
            );
          })}
        </div>
      </LayoutGroup>

      <ul className="mt-5 grid items-start gap-3 md:grid-cols-2">
        {visible.slice(0, shown).map(({ record: p, load }) => {
          const isOpen = open === p.id;
          const panelId = `${ids}-${p.id}`;
          const prov = provenanceLabel(p);
          const title = p.illustrative?.title ?? p.summary.replace(/^Case No\. A-\d{4} is an? /, "").replace(/^\w/, (c) => c.toUpperCase());
          return (
            <li key={p.id} className={`rounded-2xl border bg-card transition-colors ${isOpen ? "border-ink/30" : "border-hairline hover:border-ink/25"}`}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : p.id)}
                className="grid w-full gap-2 rounded-2xl p-5 text-left"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex h-6 items-center rounded-md px-2 text-[11.5px] font-semibold ring-1 ${OUTCOME[p.outcome]}`}>{p.outcome}</span>
                  <span className="font-mono text-[11.5px] text-muted">
                    {p.zone ? nb(p.zone) : "Zone not stated"}
                    {p.decisionDate ? ` · ${dateText(p.decisionDate)}` : ""}
                  </span>
                  <span className="ml-auto font-mono text-[11.5px] font-medium text-ink-2">{p.caseNumber}</span>
                </span>
                <span className="flex items-start gap-3">
                  <span className={`flex-1 text-[14.5px] font-semibold leading-snug ${isOpen ? "" : "line-clamp-2"}`}>{nb(title)}</span>
                  <ChevronDown className={`mt-0.5 size-4 shrink-0 text-muted transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex h-5 items-center gap-1 rounded px-1.5 text-[11px] font-medium ring-1 ${TONE[prov.tone]}`} data-provenance={prov.tone}>
                    {prov.tone === "template" ? null : <FileSearch className="size-3" aria-hidden />}
                    {prov.label}
                  </span>
                  {p.bottleneckTags.map((t) => (
                    <span key={t} className="rounded bg-canvas px-1.5 py-0.5 text-[11px] text-ink-2 ring-1 ring-hairline">
                      {t}
                    </span>
                  ))}
                </span>
              </button>

              <AnimatePresence initial={false}>
                {isOpen ? (
                  <motion.div
                    id={panelId}
                    key="panel"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.24, ease: EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <dl className="grid gap-3 border-t border-dashed border-hairline px-5 pb-5 pt-4 text-[13.5px] leading-relaxed">
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">{p.illustrative ? "The bottleneck" : "The request"}</dt>
                        <dd className="mt-0.5 text-ink">{nb(p.summary)}</dd>
                      </div>
                      {p.verbatimHolding ? (
                        <div>
                          <dt className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">
                            <Gavel className="size-3.5" aria-hidden /> Holding, verbatim from the OCR text
                          </dt>
                          <dd>
                            <blockquote className="mt-1 border-l-2 border-ink/25 pl-3 text-ink">{p.verbatimHolding}</blockquote>
                          </dd>
                        </div>
                      ) : p.illustrative ? (
                        <>
                          <div>
                            <dt className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">
                              <Gavel className="size-3.5" aria-hidden /> Illustrative ruling (paraphrase, not a Board case)
                            </dt>
                            <dd className="mt-0.5 text-ink">{nb(p.illustrative.ruling)}</dd>
                          </div>
                          <div>
                            <dt className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">What to do differently</dt>
                            <dd className="mt-0.5 text-ink-2">{nb(p.illustrative.takeaway)}</dd>
                          </div>
                        </>
                      ) : null}
                      <div>
                        <dt className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">Provenance</dt>
                        <dd className="mt-0.5 font-mono text-[11.5px] leading-relaxed text-ink-2">
                          {p.ocrMetadata.sourcePdfName ?? "no source document"} · {p.ocrMetadata.pageCount} pp ·{" "}
                          {p.ocrMetadata.charCountBeforeOcr.toLocaleString("en-US")} chars before OCR · {p.ocrMetadata.ocrEngine} · verified by a person:{" "}
                          {p.ocrMetadata.verifiedByHuman ? "yes" : "no"}
                        </dd>
                      </div>
                      {p.citations.length ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {p.citations.slice(0, 8).map((c) => (
                            <span key={c} className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink-2 ring-1 ring-hairline">
                              {c}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </dl>
                    <div className="flex flex-wrap gap-2 px-5 pb-5">
                      {p.sourceUrl ? (
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-10 items-center gap-2 rounded-lg border border-hairline bg-card px-4 text-[13.5px] font-semibold hover:border-ink/40"
                        >
                          Open the Board&rsquo;s PDF <ArrowUpRight className="size-3.5" aria-hidden />
                        </a>
                      ) : null}
                      {load ? (
                        <motion.button
                          type="button"
                          onClick={() => loadScenario(load)}
                          {...PRESS}
                          className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-ink-2"
                        >
                          <Play className="size-3.5" aria-hidden />
                          Load Similar Scenario into Workbench
                        </motion.button>
                      ) : null}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-hairline px-4 py-6 text-center text-[13.5px] text-muted">
          No rulings match{q ? ` “${q}”` : ""}{filter !== "any" ? ` with the ${active.label.toLowerCase()} filter` : ""}. Try fewer words.
        </p>
      ) : null}

      {visible.length > shown ? (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE * 2)}
            className="inline-flex h-9 items-center rounded-lg border border-hairline bg-card px-4 text-[13px] font-medium hover:border-ink/40"
          >
            Show {Math.min(PAGE * 2, visible.length - shown)} more
          </button>
        </div>
      ) : null}

      <div className="mt-6 grid gap-3 rounded-xl border border-hairline bg-canvas/60 p-4 text-[12.5px] leading-relaxed text-ink-2 md:grid-cols-[1fr_auto] md:items-start">
        <div className="grid gap-1.5">
          <p>
            <span className="font-semibold text-ink">About these records. </span>
            {disclaimer}
          </p>
          <p>
            <span className="font-semibold text-ink">Variance standard ({varianceStandard.citation}). </span>
            {varianceStandard.summary}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start md:flex-col">
          <a
            href="/data/precedents/md-montgomery-county.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-card px-3 text-[12.5px] font-medium hover:border-ink/40"
          >
            View JSON <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-hairline bg-card px-3 text-[12.5px] font-medium hover:border-ink/40"
          >
            Board opinions <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );
}
