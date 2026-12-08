"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import { EASE_DRAWER } from "@/lib/motion";
import { RULESET_JSON_SCHEMA, type JsonSchema } from "@/lib/rulesetSchema";
import { RULESET_TEMPLATE } from "@/lib/rulesetTemplate";
import { SchemaValidator } from "./SchemaValidator";

/** What each top-level key holds, in words. Types and required flags are read from the schema. */
const FIELD_NOTES: Record<string, string> = {
  $schema: "Optional pointer to /schemas/ruleset.schema.json.",
  schemaVersion: "Schema the file follows. Currently 1.0.0.",
  jurisdictionId: "<state>-<place>, lowercase: md-montgomery-county, dc-washington.",
  jurisdictionName: "Name shown in the switcher and on the audit sheet.",
  state: "Two-letter state or district code.",
  rulesetVersion: "Your own version stamp, YYYY.MM.DD-rN. Bump it on every change.",
  ordinance: "The ordinance or amendment the rules come from, its enacted, effective and last-reviewed dates, and source URLs.",
  verification: "How the values were checked, and the path of every value not yet read in the primary text.",
  structureTypes: "Which of DETACHED, ATTACHED and GARAGE_CONVERSION the code allows, with the label to show.",
  zones: "One entry per zone: minimum lot, coverage, side and rear setbacks, height, citation; optional permission and principal-dwelling minimums.",
  floorAreaRules: "Size cap as a percentage of the house, an optional hard cap in sq ft, and which structure types it binds.",
  accessoryBuilding: "Footprint and story limits for a separate building, and access rules. null if the code has none.",
  fireSuppression: "When sprinklers are triggered and a cost range. null if no ADU-specific rule.",
  parking: "Spaces required and any transit exemption radius.",
  licensingAndSequence: "Filing steps in order (agency, action, waits, fees, when they apply), owner occupancy, and any limit on ADUs per owner.",
  affordabilityWaiver: "Fee waiver for income-restricted units. null if none.",
  municipalCarveOuts: "Towns inside the jurisdiction that run their own rules. Empty array if none.",
  disclaimer: "Plain statement of what the screen is and is not.",
  shortLabel: "Optional. Stamp for the header pill and the switcher, e.g. \"11 DCMR • ZR16\".",
  reliefBody: "Optional. Who grants zoning relief, named in summaries and the checklist.",
  presets: "Optional. One-click scenarios for the workbench, run against this file.",
  traps: "Optional. Easy-to-miss rules shown as trap cards when their conditions hold (DETACHED, RENTAL, ZONING_RELIEF, ...).",
  questions: "Optional. Questions for the zoning office, shown when their conditions hold.",
  confidenceModel: "Optional. Points for each confidence adjustment; the engine's defaults apply when omitted.",
  softCosts: "Optional. A labeled estimate of design-revision fees avoided, for the cost strip.",
  extensions: "Optional. Jurisdiction-specific data that the generic engine does not read.",
};

function typeOf(s: JsonSchema): string {
  const t = Array.isArray(s.type) ? s.type.join(" | ") : (s.type ?? "any");
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  return t;
}

const TEMPLATE_JSON = JSON.stringify(RULESET_TEMPLATE, null, 2);

export function SchemaSpecDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open, onClose]);

  const required = new Set(RULESET_JSON_SCHEMA.required ?? []);
  const fields = Object.entries(RULESET_JSON_SCHEMA.properties ?? {});

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(TEMPLATE_JSON);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Clipboard blocked: the template is still selectable below. */
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="schema-spec-title" data-print="hide">
          <motion.div
            className="absolute inset-0 bg-ink/25"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={onClose}
          />
          <motion.aside
            className="absolute inset-y-0 right-0 flex w-full max-w-[720px] flex-col border-l border-hairline bg-card shadow-[-24px_0_60px_-30px_rgba(15,23,42,0.35)]"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.32, ease: EASE_DRAWER }}
          >
            <div className="flex items-start gap-3 border-b border-hairline px-5 py-4">
              <div className="min-w-0">
                <h2 id="schema-spec-title" className="text-[15px] font-semibold">
                  Schema spec: add a city
                </h2>
                <p className="mt-0.5 text-[13px] text-muted">
                  A jurisdiction is one JSON file. Write it from the code, validate it here, and the generic engine evaluates it with no new logic.
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                className="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink"
                aria-label="Close schema spec"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <ol className="grid gap-2 text-[13.5px] leading-relaxed text-ink-2">
                <li>
                  <span className="font-semibold text-ink">1.</span> In a clone of the repository, run
                  <code className="mt-1 block overflow-x-auto rounded-md bg-canvas px-2 py-1.5 font-mono text-[12px] text-ink">
                    npm run new-jurisdiction -- va-arlington &quot;Arlington County, VA&quot; VA
                  </code>
                  It writes <code className="font-mono text-[12px]">src/data/rulesets/va-arlington.json</code> from the template below and registers it.
                  The city appears in the switcher with its own results, audit sheet and JSON URL; no code changes.
                </li>
                <li>
                  <span className="font-semibold text-ink">2.</span> Replace every value from the ordinance and cite the section on each rule. Add zones,
                  presets, traps and questions. List any value you took from a secondary source under{" "}
                  <code className="font-mono text-[12px]">verification.unverified</code>; the report shows those to users.
                </li>
                <li>
                  <span className="font-semibold text-ink">3.</span> Validate it below, or run <code className="font-mono text-[12px]">npm run build</code>, which
                  rejects a file that does not match the schema, a preset that names a missing zone, or an id that does not match the file name.
                </li>
              </ol>

              <div className="mt-4 flex flex-wrap gap-2 text-[12.5px]">
                {[
                  ["/schemas/ruleset.schema.json", "ruleset.schema.json"],
                  ["/data/rulesets/md-montgomery-county.json", "md-montgomery-county.json"],
                  ["/data/rulesets/dc-washington.json", "dc-washington.json"],
                ].map(([href, label]) => (
                  <a
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2.5 font-mono text-[12px] text-ink hover:border-ink/40"
                  >
                    {label} <ExternalLink className="size-3" aria-hidden />
                  </a>
                ))}
              </div>

              <h3 className="mt-6 text-[13px] font-semibold uppercase tracking-[0.05em] text-muted">Top-level fields</h3>
              <div className="mt-2 overflow-x-auto rounded-lg border border-hairline">
                <table className="w-full min-w-[560px] border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-hairline text-[11px] uppercase tracking-[0.04em] text-muted">
                      <th scope="col" className="px-3 py-2 font-medium">Field</th>
                      <th scope="col" className="px-3 py-2 font-medium">Type</th>
                      <th scope="col" className="px-3 py-2 font-medium">What it holds</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {fields.map(([key, s]) => (
                      <tr key={key} className="align-top">
                        <td className="px-3 py-2 font-mono text-[12px] text-ink">
                          {key}
                          {required.has(key) ? <span className="ml-1 text-block" title="Required">*</span> : null}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11.5px] text-ink-2">{typeOf(s)}</td>
                        <td className="px-3 py-2 leading-snug text-ink-2">{FIELD_NOTES[key] ?? s.description ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1.5 text-[12px] text-muted">
                <span className="text-block">*</span> required. Nested objects reject keys the schema does not name.
              </p>

              <div className="mt-6 flex items-center gap-2">
                <h3 className="text-[13px] font-semibold uppercase tracking-[0.05em] text-muted">Minimal valid template</h3>
                <button
                  type="button"
                  onClick={copy}
                  className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2.5 text-[12.5px] font-medium hover:border-ink/40"
                >
                  {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                  {copied ? "Copied" : "Copy template"}
                </button>
              </div>
              <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-hairline bg-canvas px-3 py-2 font-mono text-[11.5px] leading-relaxed text-ink">
                {TEMPLATE_JSON}
              </pre>

              <h3 className="mt-6 mb-2 text-[13px] font-semibold uppercase tracking-[0.05em] text-muted">Validate a ruleset</h3>
              <SchemaValidator compact />
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
