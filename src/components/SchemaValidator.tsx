"use client";

import { useId, useState } from "react";
import { CheckCircle2, FileJson, XCircle } from "lucide-react";
import { validateAgainstSchema, type SchemaIssue } from "@/lib/rulesetSchema";
import { RULESET_TEMPLATE } from "@/lib/rulesetTemplate";

type Result = { kind: "ok"; zones: number; steps: number; unverified: number } | { kind: "issues"; issues: SchemaIssue[] } | { kind: "parse"; message: string };

/** Checks that apply across fields, mirroring src/lib/rulesets.ts. */
function crossChecks(r: Record<string, unknown>): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const steps = ((r.licensingAndSequence as { steps?: { order?: number }[] } | undefined)?.steps ?? []) as { order?: number }[];
  steps.forEach((s, i) => {
    if (s.order !== i + 1) issues.push({ path: `$.licensingAndSequence.steps[${i}].order`, message: `should be ${i + 1}: steps are numbered 1..n in order` });
  });
  const offered = Object.keys((r.structureTypes as Record<string, string> | undefined) ?? {});
  const applies = ((r.floorAreaRules as { appliesTo?: string[] } | undefined)?.appliesTo ?? []) as string[];
  applies.forEach((t, i) => {
    if (!offered.includes(t)) issues.push({ path: `$.floorAreaRules.appliesTo[${i}]`, message: `${t} is not offered in structureTypes` });
  });
  if (r.zones && typeof r.zones === "object" && !Object.keys(r.zones).length) issues.push({ path: "$.zones", message: "needs at least one zone" });
  const zones = Object.keys((r.zones as Record<string, unknown> | undefined) ?? {});
  const access = new Set([
    "NONE",
    ...(((r.accessoryBuilding as { permanentAccess?: { options?: { id: string }[] } | null } | null | undefined)?.permanentAccess?.options ?? []).map((o) => o.id)),
  ]);
  ((r.presets as { zone?: string; aduType?: string; access?: string }[] | undefined) ?? []).forEach((p, i) => {
    if (p.zone && !zones.includes(p.zone)) issues.push({ path: `$.presets[${i}].zone`, message: `${p.zone} is not one of the zones` });
    if (p.aduType && !offered.includes(p.aduType)) issues.push({ path: `$.presets[${i}].aduType`, message: `${p.aduType} is not offered in structureTypes` });
    if (p.access && !access.has(p.access)) issues.push({ path: `$.presets[${i}].access`, message: `${p.access} is not a permanentAccess option` });
  });
  return issues;
}

export function validateRulesetText(text: string): Result {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { kind: "parse", message: e instanceof Error ? e.message : "Not valid JSON" };
  }
  const issues = validateAgainstSchema(parsed);
  if (!issues.length && parsed && typeof parsed === "object") issues.push(...crossChecks(parsed as Record<string, unknown>));
  if (issues.length) return { kind: "issues", issues };
  const r = parsed as { zones: object; licensingAndSequence: { steps: unknown[] }; verification: { unverified: unknown[] } };
  return { kind: "ok", zones: Object.keys(r.zones).length, steps: r.licensingAndSequence.steps.length, unverified: r.verification.unverified.length };
}

/** In-browser validator for a pasted ruleset. Nothing is uploaded: the check runs in this tab. */
export function SchemaValidator({ compact = false }: { compact?: boolean }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const id = useId();

  const load = async (what: "template" | "dc" | "moco") => {
    setResult(null);
    if (what === "template") {
      setText(JSON.stringify(RULESET_TEMPLATE, null, 2));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/data/rulesets/${what === "dc" ? "dc-washington" : "md-montgomery-county"}.json`);
      setText(await res.text());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">
          Paste a ruleset JSON
        </label>
        <div className="flex flex-wrap gap-1.5 sm:ml-auto">
          {(
            [
              ["template", "Load template"],
              ["dc", "Load D.C."],
              ["moco", "Load Montgomery County"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => void load(k)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline bg-card px-2.5 text-[12.5px] font-medium hover:border-ink/40"
            >
              <FileJson className="size-3.5" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>
      <textarea
        id={id}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
        }}
        spellCheck={false}
        rows={compact ? 8 : 12}
        placeholder='{ "schemaVersion": "1.0.0", "jurisdictionId": "xx-your-city", … }'
        className="w-full resize-y rounded-lg border border-hairline bg-white px-3 py-2 font-mono text-[12px] leading-relaxed text-ink outline-none placeholder:text-[#94A3B8] focus:border-ink"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!text.trim() || loading}
          onClick={() => setResult(validateRulesetText(text))}
          className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-[13px] font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
        >
          Validate against schema v1
        </button>
        <span className="text-[12px] text-muted">Runs in your browser. Nothing is uploaded.</span>
      </div>
      <div aria-live="polite">
        {result?.kind === "ok" ? (
          <p className="flex items-start gap-2 rounded-lg border border-pass/30 bg-[#ECFDF5]/70 px-3 py-2 text-[13px] text-[#047857]" data-validator="ok">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            Valid ruleset: {result.zones} zone{result.zones === 1 ? "" : "s"}, {result.steps} filing step{result.steps === 1 ? "" : "s"}, {result.unverified} value
            {result.unverified === 1 ? "" : "s"} marked unverified.
          </p>
        ) : result?.kind === "parse" ? (
          <p className="flex items-start gap-2 rounded-lg border border-block/30 bg-[#FFF1F2]/70 px-3 py-2 text-[13px] text-[#BE123C]" data-validator="parse">
            <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> Not valid JSON: {result.message}
          </p>
        ) : result?.kind === "issues" ? (
          <div className="rounded-lg border border-block/30 bg-[#FFF1F2]/70 px-3 py-2 text-[13px] text-[#BE123C]" data-validator="issues">
            <p className="flex items-center gap-2 font-medium">
              <XCircle className="size-4 shrink-0" aria-hidden /> {result.issues.length} issue{result.issues.length === 1 ? "" : "s"}
            </p>
            <ul className="mt-1.5 grid max-h-48 gap-1 overflow-auto font-mono text-[11.5px] leading-snug">
              {result.issues.slice(0, 50).map((i, n) => (
                <li key={n}>
                  {i.path} {i.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
