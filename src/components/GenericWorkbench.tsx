"use client";

import { useEffect, useId, useRef, useState } from "react";
import { motion } from "framer-motion";
import { BookOpenCheck, ExternalLink, Loader2, Play } from "lucide-react";
import { PRESS } from "@/lib/motion";
import type { GenericInputs, HouseForm } from "@/lib/engine/generic";
import type { GenericAnalysisResponse } from "@/lib/types";
import type { Permission, Preset as RulesetPreset, StructureType } from "@/types/ruleset";
import { Field, NumberInput, Segmented, StepHeading, Toggle, inputCls } from "./form";
import { ResultsReport } from "./ResultsReport";
import { genericReportView } from "@/lib/reportView";
import { SitePlan } from "./SitePlan";

/** What the client needs from a unified ruleset to draw the form. Built on the server. */
export interface GenericRulesetView {
  jurisdictionId: GenericInputs["jurisdictionId"];
  jurisdictionName: string;
  shortLabel: string;
  rulesetVersion: string;
  ordinance: string;
  effectiveDate: string;
  lastReviewed: string;
  sourceUrls: string[];
  verificationNotes: string[];
  structureTypes: { id: StructureType; label: string }[];
  zones: {
    id: string;
    label: string;
    minLotSqFt: number;
    coveragePct: number;
    rowCoveragePct: number | null;
    sideSetbackFt: number;
    rearSetbackFt: number;
    maxHeightFt: number;
    maxStories: number | null;
    inDwelling: Permission;
    accessoryBuilding: Permission;
    byRightIfBuiltBefore: string | null;
    secondUnitIsPrincipal: boolean;
    note: string | null;
  }[];
  accessOptions: { id: string; label: string }[];
  accessoryAllowance: { fixedSqFt: number | null; pctOfRearYard: number | null };
  /** One-click scenarios, from the ruleset's `presets`. */
  presets: RulesetPreset[];
}

interface Params {
  zone: string;
  aduType: StructureType;
  houseForm: HouseForm;
  sqft: string;
  houseSqFt: string;
  lotSqFt: string;
  lotWidthFt: string;
  stories: 1 | 2;
  heightFt: string;
  access: string;
  ownerOccupied: boolean;
  existingBuilding: boolean;
  willRent: boolean;
}

/** A ruleset preset as form values. */
function presetParams(p: RulesetPreset): Params {
  const text = (n: number) => (n > 0 ? String(n) : "");
  return {
    zone: p.zone,
    aduType: p.aduType,
    houseForm: p.houseForm,
    sqft: text(p.aduSqFt),
    houseSqFt: text(p.houseSqFt),
    lotSqFt: text(p.lotSqFt),
    lotWidthFt: text(p.lotWidthFt),
    stories: p.accessoryStories === 2 ? 2 : 1,
    heightFt: text(p.accessoryHeightFt),
    access: p.access,
    ownerOccupied: p.ownerOccupied,
    existingBuilding: p.accessoryBuildingExisting,
    willRent: p.willRent,
  };
}

const HOUSE_FORMS: { value: HouseForm; label: string }[] = [
  { value: "DETACHED", label: "Detached" },
  { value: "SEMI_DETACHED", label: "Semi-detached" },
  { value: "ROW", label: "Row house" },
];

const PERMISSION_TEXT: Record<Permission, string> = { BY_RIGHT: "by right", SPECIAL_EXCEPTION: "special exception", NOT_PERMITTED: "not permitted" };
const STEP_MS = 380;
const URL_KEYS = ["ruleset", "zone", "placement", "houseForm", "sqft", "houseSqft", "lotSqft", "lotWidth", "stories", "heightFt", "access", "owner", "existing", "rent"] as const;

const toNum = (s: string) => {
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toInputs(id: GenericInputs["jurisdictionId"], p: Params): Partial<GenericInputs> & { jurisdictionId: GenericInputs["jurisdictionId"] } {
  return {
    jurisdictionId: id,
    zone: p.zone,
    aduType: p.aduType,
    houseForm: p.houseForm,
    aduSqFt: toNum(p.sqft),
    houseSqFt: toNum(p.houseSqFt),
    lotSqFt: toNum(p.lotSqFt),
    lotWidthFt: toNum(p.lotWidthFt),
    accessoryStories: p.stories,
    accessoryHeightFt: toNum(p.heightFt),
    access: p.access,
    ownerOccupied: p.ownerOccupied,
    accessoryBuildingExisting: p.existingBuilding,
    willRent: p.willRent,
  };
}

/** The address that reopens this jurisdiction and project. */
function urlFor(jurisdictionId: string, params: Params, href: string): URL {
  const url = new URL(href);
  for (const k of Array.from(url.searchParams.keys())) url.searchParams.delete(k);
  url.hash = "";
  const v: Record<(typeof URL_KEYS)[number], string> = {
    ruleset: jurisdictionId,
    zone: params.zone,
    placement: params.aduType === "ATTACHED" ? "in-house" : "accessory",
    houseForm: params.houseForm.toLowerCase().replace("_", "-"),
    sqft: String(toNum(params.sqft)),
    houseSqft: String(toNum(params.houseSqFt)),
    lotSqft: String(toNum(params.lotSqFt)),
    lotWidth: String(toNum(params.lotWidthFt)),
    stories: String(params.stories),
    heightFt: String(toNum(params.heightFt)),
    access: params.access,
    owner: params.ownerOccupied ? "1" : "0",
    existing: params.existingBuilding ? "1" : "0",
    rent: params.willRent ? "1" : "0",
  };
  for (const k of URL_KEYS) url.searchParams.set(k, v[k]);
  return url;
}

function readUrl(view: GenericRulesetView, base: Params): Params {
  const q = new URLSearchParams(window.location.search);
  if (q.get("ruleset") !== view.jurisdictionId) return base;
  const zone = view.zones.find((z) => z.id.toLowerCase() === (q.get("zone") ?? "").toLowerCase())?.id ?? base.zone;
  const placement = q.get("placement");
  const aduType = placement === "accessory" ? "DETACHED" : placement === "in-house" ? "ATTACHED" : base.aduType;
  const form = HOUSE_FORMS.find((f) => f.value.toLowerCase().replace("_", "-") === q.get("houseForm"))?.value ?? base.houseForm;
  const area = (k: string, fallback: string) => {
    const v = q.get(k);
    return v !== null && /^\d{1,8}$/.test(v) ? v : fallback;
  };
  const bool = (k: string, fallback: boolean) => (q.get(k) === "1" ? true : q.get(k) === "0" ? false : fallback);
  const access = view.accessOptions.find((o) => o.id === q.get("access"))?.id ?? (q.get("access") === "NONE" ? "NONE" : base.access);
  return {
    zone,
    aduType,
    houseForm: form,
    sqft: area("sqft", base.sqft),
    houseSqFt: area("houseSqft", base.houseSqFt),
    lotSqFt: area("lotSqft", base.lotSqFt),
    lotWidthFt: area("lotWidth", base.lotWidthFt),
    stories: q.get("stories") === "1" ? 1 : q.get("stories") === "2" ? 2 : base.stories,
    heightFt: area("heightFt", base.heightFt),
    access,
    ownerOccupied: bool("owner", base.ownerOccupied),
    existingBuilding: bool("existing", base.existingBuilding),
    willRent: bool("rent", base.willRent),
  };
}

export function GenericWorkbench({ view }: { view: GenericRulesetView }) {
  const presets = view.presets.map((p) => ({ label: p.label, params: presetParams(p) }));
  const defaults: Params = presets[0]?.params ?? {
    zone: view.zones[0]!.id,
    aduType: view.structureTypes[0]!.id,
    houseForm: "DETACHED",
    sqft: "",
    houseSqFt: "",
    lotSqFt: "",
    lotWidthFt: "",
    stories: 1,
    heightFt: "",
    access: "NONE",
    ownerOccupied: true,
    existingBuilding: false,
    willRent: true,
  };
  const [params, setParams] = useState<Params>(defaults);
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "error">("idle");
  const [report, setReport] = useState<GenericAnalysisResponse | null>(null);
  const runId = useRef(0);
  const ids = useId();
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setParams((p) => ({ ...p, [k]: v }));

  const urlRead = useRef(false);
  useEffect(() => {
    setParams((p) => readUrl(view, p));
    urlRead.current = true;
  }, [view]);
  useEffect(() => {
    if (!urlRead.current) return;
    const t = window.setTimeout(() => {
      const url = urlFor(view.jurisdictionId, params, window.location.href);
      url.hash = new URL(window.location.href).hash;
      window.history.replaceState(window.history.state, "", url);
    }, 250);
    return () => window.clearTimeout(t);
  }, [params, view.jurisdictionId]);

  // The inputs of the run on screen, so the shareable link reproduces that report even if the form changed since.
  const [runParams, setRunParams] = useState<Params | null>(null);
  const getShareUrl = () => urlFor(view.jurisdictionId, runParams ?? params, window.location.href).toString();

  const run = async (p: Params) => {
    const id = ++runId.current;
    setRunParams(p);
    setPhase("running");
    setReport(null);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("results")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    try {
      const [res] = await Promise.all([
        fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jurisdictionId: view.jurisdictionId, genericInputs: toInputs(view.jurisdictionId, p) }),
        }),
        wait(STEP_MS),
      ]);
      if (!res.ok) throw new Error("analyze");
      const json = (await res.json()) as GenericAnalysisResponse;
      if (id !== runId.current) return;
      setReport(json);
      setPhase("done");
    } catch {
      if (id === runId.current) setPhase("error");
    }
  };

  const zone = view.zones.find((z) => z.id === params.zone) ?? view.zones[0]!;
  const detached = params.aduType !== "ATTACHED";
  const coverageCap = params.houseForm === "ROW" && zone.rowCoveragePct !== null ? zone.rowCoveragePct : zone.coveragePct;
  const footprint = detached ? toNum(params.sqft) / params.stories : 0;
  const running = phase === "running";
  const permission = detached ? zone.accessoryBuilding : zone.inDwelling;
  const accessoryAllowance = Math.max(
    view.accessoryAllowance.fixedSqFt ?? 0,
    view.accessoryAllowance.pctOfRearYard !== null ? (view.accessoryAllowance.pctOfRearYard / 100) * zone.rearSetbackFt * toNum(params.lotWidthFt) : 0,
  );

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_24px_48px_-28px_rgba(15,23,42,0.18)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline px-5 py-3.5 sm:px-6">
          <h2 className="text-[15px] font-semibold">Diagnostic workbench · {view.jurisdictionName}</h2>
          <p className="text-[13px] text-muted">Checked against the zoning regulations themselves; no document step.</p>
        </div>
        <p className="border-b border-hairline bg-[#FFFBEB] px-5 py-2.5 text-[12.5px] leading-snug text-ink-2 sm:px-6" data-testid="secondary-ruleset-note">
          <span className="font-semibold text-ink">Less detailed than Montgomery County.</span> This rule set checks zoning. It has
          only the zoning-relief fee, no building-permit fee schedule, whole-project budget or building-code checks yet, and items
          marked &ldquo;not verified&rdquo; in the report have not been checked against the primary text. Reviewed {view.lastReviewed}.
        </p>

        <div className="grid lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
          <section aria-labelledby={`${ids}-s1`} className="border-hairline p-5 sm:p-6 lg:col-span-5 lg:col-start-1 lg:row-start-1 lg:border-r">
            <StepHeading n={1} id={`${ids}-s1`} title="Compiled ruleset" />
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[12.5px]">
              <dt className="text-muted">Source</dt>
              <dd className="font-medium text-ink">{view.ordinance}</dd>
              <dt className="text-muted">Effective</dt>
              <dd className="font-mono text-ink-2 tabular">{view.effectiveDate}</dd>
              <dt className="text-muted">Reviewed</dt>
              <dd className="font-mono text-ink-2 tabular">{view.lastReviewed}</dd>
              <dt className="text-muted">Ruleset</dt>
              <dd className="font-mono text-ink-2">
                {view.jurisdictionId} v{view.rulesetVersion}
              </dd>
            </dl>
            <ul className="mt-4 grid gap-2 text-[12.5px] leading-relaxed text-ink-2">
              {view.verificationNotes.slice(2, 5).map((n) => (
                <li key={n} className="flex gap-2">
                  <BookOpenCheck className="mt-0.5 size-3.5 shrink-0 text-pass" aria-hidden />
                  <span>{n}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={`/data/rulesets/${view.jurisdictionId}.json`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2.5 text-[12.5px] font-medium hover:border-ink/40"
              >
                Ruleset JSON <ExternalLink className="size-3.5" aria-hidden />
              </a>
              {view.sourceUrls[0] ? (
                <a
                  href={view.sourceUrls[0]}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2.5 text-[12.5px] font-medium hover:border-ink/40"
                >
                  Official source <ExternalLink className="size-3.5" aria-hidden />
                </a>
              ) : null}
            </div>
          </section>

          <section aria-labelledby={`${ids}-s2`} className="border-t border-hairline p-5 sm:p-6 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 lg:border-t-0">
            <StepHeading n={2} id={`${ids}-s2`} title="Project parameters" />
            {presets.length ? (
              <div className="mt-4">
                <p className="text-[12.5px] text-muted">Try a scenario. Each one fills the form and runs the diagnostic.</p>
                <div className="mt-2 grid gap-1.5">
                  {presets.map((preset) => (
                    <motion.button
                      key={preset.label}
                      type="button"
                      disabled={running}
                      onClick={() => {
                        setParams(preset.params);
                        void run(preset.params);
                      }}
                      {...(running ? {} : PRESS)}
                      className="group flex items-center gap-2.5 rounded-lg border border-hairline px-3 py-2 text-left text-[13px] text-ink-2 transition-colors hover:border-ink/35 hover:text-ink disabled:opacity-60"
                    >
                      <Play className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-pass" aria-hidden />
                      {preset.label}
                    </motion.button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Zoning district" className="sm:col-span-2">
                <Segmented name={`${ids}-zone`} value={params.zone} options={view.zones.map((z) => ({ value: z.id, label: z.id }))} onChange={(v) => set("zone", v)} mono grid gridCols={4} />
                <p className="mt-1.5 font-mono text-[11.5px] leading-snug text-muted tabular" aria-live="polite">
                  {zone.id}: lot occupancy {zone.coveragePct}%{zone.rowCoveragePct !== null ? ` (row ${zone.rowCoveragePct}%)` : ""} · rear yard {zone.rearSetbackFt}′ ·
                  accessory {zone.maxHeightFt}′{zone.maxStories ? ` / ${zone.maxStories} stories` : ""} · unit {PERMISSION_TEXT[permission]}
                  {zone.secondUnitIsPrincipal ? " (as a flat)" : ""}
                </p>
              </Field>

              <Field label="Where the unit goes" className="sm:col-span-2">
                <Segmented name={`${ids}-type`} value={params.aduType} options={view.structureTypes.map((t) => ({ value: t.id, label: t.label }))} onChange={(v) => set("aduType", v)} />
              </Field>

              <Field label="House form" className="sm:col-span-2">
                <Segmented name={`${ids}-form`} value={params.houseForm} options={HOUSE_FORMS} onChange={(v) => set("houseForm", v)} />
              </Field>

              <Field label="Unit floor area" htmlFor={`${ids}-sqft`}>
                <NumberInput id={`${ids}-sqft`} value={params.sqft} onChange={(v) => set("sqft", v)} unit="sq ft" />
              </Field>
              <Field label={detached ? "Main house floor area" : "House floor area, unit included"} htmlFor={`${ids}-house`}>
                <NumberInput id={`${ids}-house`} value={params.houseSqFt} onChange={(v) => set("houseSqFt", v)} unit="sq ft" />
              </Field>
              <Field label="Lot area" htmlFor={`${ids}-lot`}>
                <NumberInput id={`${ids}-lot`} value={params.lotSqFt} onChange={(v) => set("lotSqFt", v)} unit="sq ft" />
              </Field>
              <Field label="Lot width" htmlFor={`${ids}-width`}>
                <NumberInput id={`${ids}-width`} value={params.lotWidthFt} onChange={(v) => set("lotWidthFt", v)} unit="ft" />
              </Field>

              {detached ? (
                <>
                  <Field label="Accessory building stories">
                    <Segmented
                      name={`${ids}-stories`}
                      value={String(params.stories) as "1" | "2"}
                      options={[
                        { value: "1", label: "1 story" },
                        { value: "2", label: "2 stories" },
                      ]}
                      onChange={(v) => set("stories", v === "2" ? 2 : 1)}
                    />
                  </Field>
                  <Field label="Accessory building height" htmlFor={`${ids}-height`}>
                    <NumberInput id={`${ids}-height`} value={params.heightFt} onChange={(v) => set("heightFt", v)} unit="ft" />
                  </Field>
                  {view.accessOptions.length ? (
                    <Field label="Permanent access to a street" htmlFor={`${ids}-access`} className="sm:col-span-2">
                      <select id={`${ids}-access`} value={params.access} onChange={(e) => set("access", e.target.value)} className={inputCls}>
                        {view.accessOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                        <option value="NONE">None of these</option>
                      </select>
                    </Field>
                  ) : null}
                  <p className="font-mono text-[11.5px] text-muted sm:col-span-2" aria-live="polite">
                    Footprint {Math.round(footprint).toLocaleString("en-US")} sq ft of {Math.round(accessoryAllowance).toLocaleString("en-US")} sq ft allowed
                  </p>
                  {zone.byRightIfBuiltBefore ? (
                    <div className="sm:col-span-2">
                      <Toggle
                        checked={params.existingBuilding}
                        onChange={(v) => set("existingBuilding", v)}
                        label={`The accessory building already stood on ${zone.byRightIfBuiltBefore} and will not be expanded`}
                      />
                    </div>
                  ) : null}
                </>
              ) : null}

              <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2 sm:gap-5">
                <Toggle checked={params.ownerOccupied} onChange={(v) => set("ownerOccupied", v)} label="The owner lives in the house or the unit" />
                <Toggle checked={params.willRent} onChange={(v) => set("willRent", v)} label="The unit will be rented" />
              </div>
            </div>
          </section>

          <div className="border-t border-hairline p-5 sm:p-6 lg:col-span-5 lg:col-start-1 lg:row-start-2 lg:border-r lg:border-t-0 lg:pt-0">
            <p className="mb-2 text-[12.5px] font-medium text-ink-2 lg:sr-only">Live site plan</p>
            <div className="mx-auto w-full max-w-[360px] rounded-xl border border-hairline bg-canvas/50 p-4 lg:max-w-none">
              <SitePlan
                zone={zone.id}
                frontSetbackFt={10}
                aduType={params.aduType}
                aduSqFt={detached ? footprint : toNum(params.sqft)}
                primarySqFt={toNum(params.houseSqFt) || 1800}
                lotSqFt={toNum(params.lotSqFt) || zone.minLotSqFt}
                sideSetbackFt={params.houseForm === "ROW" ? 0 : zone.sideSetbackFt}
                rearSetbackFt={zone.rearSetbackFt}
                maxCoveragePct={coverageCap}
                legacyGarageSetbackFt={0}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline bg-canvas/60 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <p className="text-[12.5px] text-muted">Every rule runs against {view.jurisdictionId}.json. No AI step: same inputs, same report.</p>
          <motion.button
            type="button"
            disabled={running}
            onClick={() => void run(params)}
            {...(running ? {} : PRESS)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-ink px-5 text-[14px] font-semibold text-white transition-colors hover:bg-ink-2 disabled:opacity-70 sm:ml-auto"
          >
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {running ? "Checking" : "Check my lot"}
          </motion.button>
        </div>
      </div>

      <section id="results" aria-label="Diagnostic results" aria-live="polite" className="mt-10 scroll-mt-24">
        {running ? (
          <div className="flex items-center gap-2 rounded-2xl border border-hairline bg-card px-5 py-6 text-[14px] text-ink-2">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Evaluating {view.jurisdictionName} rules…
          </div>
        ) : null}
        {phase === "error" ? (
          <div role="alert" className="rounded-xl border border-block/30 bg-white px-5 py-4 text-[14px] text-ink">
            The diagnostic could not reach the server. Check your connection, then run it again.
          </div>
        ) : null}
        {phase === "done" && report ? <ResultsReport key={report.generatedAt} report={genericReportView(report)} getShareUrl={getShareUrl} /> : null}
        {phase === "idle" ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] px-6 py-10 text-center">
            <p className="text-[15px] font-medium">Your verdict, rule audit and filing sequence will appear here.</p>
            <p className="mt-1 text-[13.5px] text-muted">Run the diagnostic above, or start with one of the scenarios.</p>
          </div>
        ) : null}
      </section>
    </>
  );
}
