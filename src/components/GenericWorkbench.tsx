"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ExternalLink, Loader2, Play } from "lucide-react";
import { PRESS } from "@/lib/motion";
import {
  accessOptionsFor,
  accessoryAllowance,
  accessorySetbacks,
  coverageCapFor,
  floorAreaLimit,
  type GenericInputs,
  type HouseForm,
} from "@/lib/engine/local";
import type { GenericAnalysisResponse } from "@/lib/types";
import type { Permission, Preset, Ruleset, StructureType } from "@/types/ruleset";
import { Field, NumberInput, Segmented, StepHeading, Toggle, inputCls } from "./form";
import { LimitMeters } from "./LimitMeters";
import { ResultsReport } from "./ResultsReport";
import { genericReportView } from "@/lib/reportView";
import { SitePlan } from "./SitePlan";

/**
 * The form and results for every local ruleset except Montgomery County's. It draws itself from
 * the ruleset file: a question appears only when that place's rules use the answer.
 */

interface Params {
  zone: string;
  aduType: StructureType;
  houseForm: HouseForm;
  sqft: string;
  houseSqFt: string;
  houseFootprint: string;
  lotSqFt: string;
  lotWidthFt: string;
  stories: string;
  heightFt: string;
  otherSheds: string;
  bedrooms: string;
  wholeBasement: boolean;
  access: string;
  ownerOccupied: boolean;
  existingBuilding: boolean;
  willRent: boolean;
}

/** A ruleset preset as form values. */
function presetParams(p: Preset): Params {
  const text = (n: number | undefined) => (n && n > 0 ? String(n) : "");
  return {
    zone: p.zone,
    aduType: p.aduType,
    houseForm: p.houseForm,
    sqft: text(p.aduSqFt),
    houseSqFt: text(p.houseSqFt),
    houseFootprint: text(p.houseFootprintSqFt),
    lotSqFt: text(p.lotSqFt),
    lotWidthFt: text(p.lotWidthFt),
    stories: String(p.accessoryStories || 1),
    heightFt: text(p.accessoryHeightFt),
    otherSheds: "",
    bedrooms: text(p.bedrooms),
    wholeBasement: p.wholeBasement === true,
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

const PERMISSION_TEXT: Record<Permission, string> = { BY_RIGHT: "allowed by right", SPECIAL_EXCEPTION: "needs board approval", NOT_PERMITTED: "not allowed" };
const STEP_MS = 380;
const URL_KEYS = [
  "ruleset", "zone", "placement", "houseForm", "sqft", "houseSqft", "houseFootprint", "lotSqft", "lotWidth",
  "stories", "heightFt", "otherSheds", "bedrooms", "basement", "access", "owner", "existing", "rent",
] as const;

const toNum = (s: string) => {
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toInputs(id: string, p: Params): Partial<GenericInputs> {
  return {
    jurisdictionId: id,
    zone: p.zone,
    aduType: p.aduType,
    houseForm: p.houseForm,
    aduSqFt: toNum(p.sqft),
    houseSqFt: toNum(p.houseSqFt),
    houseFootprintSqFt: toNum(p.houseFootprint),
    lotSqFt: toNum(p.lotSqFt),
    lotWidthFt: toNum(p.lotWidthFt),
    accessoryStories: toNum(p.stories) || 1,
    accessoryHeightFt: toNum(p.heightFt),
    otherAccessorySqFt: toNum(p.otherSheds),
    bedrooms: toNum(p.bedrooms),
    wholeBasement: p.wholeBasement,
    access: p.access,
    ownerOccupied: p.ownerOccupied,
    accessoryBuildingExisting: p.existingBuilding,
    willRent: p.willRent,
  };
}

/** The address that reopens this place and project. */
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
    houseFootprint: String(toNum(params.houseFootprint)),
    lotSqft: String(toNum(params.lotSqFt)),
    lotWidth: String(toNum(params.lotWidthFt)),
    stories: params.stories,
    heightFt: String(toNum(params.heightFt)),
    otherSheds: String(toNum(params.otherSheds)),
    bedrooms: String(toNum(params.bedrooms)),
    basement: params.wholeBasement ? "1" : "0",
    access: params.access,
    owner: params.ownerOccupied ? "1" : "0",
    existing: params.existingBuilding ? "1" : "0",
    rent: params.willRent ? "1" : "0",
  };
  const optional = new Set(["houseFootprint", "otherSheds", "bedrooms", "basement", "existing"]);
  for (const k of URL_KEYS) if (!optional.has(k) || v[k] !== "0") url.searchParams.set(k, v[k]);
  return url;
}

function readUrl(r: Ruleset, base: Params): Params {
  const q = new URLSearchParams(window.location.search);
  if (q.get("ruleset") !== r.jurisdictionId || !q.has("zone")) return base;
  const zone = Object.keys(r.zones).find((z) => z.toLowerCase() === (q.get("zone") ?? "").toLowerCase()) ?? base.zone;
  const placement = q.get("placement");
  const aduType = placement === "accessory" ? "DETACHED" : placement === "in-house" ? "ATTACHED" : base.aduType;
  const form = HOUSE_FORMS.find((f) => f.value.toLowerCase().replace("_", "-") === q.get("houseForm"))?.value ?? base.houseForm;
  // 0 means the field was left blank.
  const area = (k: string, fallback: string) => {
    const v = q.get(k);
    return v !== null && /^\d{1,8}(\.\d{1,2})?$/.test(v) ? (Number(v) > 0 ? v : "") : fallback;
  };
  const bool = (k: string, fallback: boolean) => (q.get(k) === "1" ? true : q.get(k) === "0" ? false : fallback);
  const access = q.get("access");
  return {
    zone,
    aduType,
    houseForm: form,
    sqft: area("sqft", base.sqft),
    houseSqFt: area("houseSqft", base.houseSqFt),
    houseFootprint: area("houseFootprint", ""),
    lotSqFt: area("lotSqft", base.lotSqFt),
    lotWidthFt: area("lotWidth", base.lotWidthFt),
    stories: ["1", "1.5", "2"].includes(q.get("stories") ?? "") ? q.get("stories")! : base.stories,
    heightFt: area("heightFt", base.heightFt),
    otherSheds: area("otherSheds", ""),
    bedrooms: area("bedrooms", ""),
    wholeBasement: bool("basement", false),
    access: access === "NONE" || r.accessoryBuilding?.permanentAccess?.options.some((o) => o.id === access) ? access! : base.access,
    ownerOccupied: bool("owner", base.ownerOccupied),
    existingBuilding: bool("existing", false),
    willRent: bool("rent", base.willRent),
  };
}

const TYPES: readonly StructureType[] = ["DETACHED", "ATTACHED", "GARAGE_CONVERSION"];

export function GenericWorkbench({ ruleset: r }: { ruleset: Ruleset }) {
  const zoneIds = Object.keys(r.zones);
  const types = TYPES.filter((t) => r.structureTypes[t]);
  const presets = useMemo(() => (r.presets ?? []).map((p) => ({ label: p.label, params: presetParams(p) })), [r]);
  const [params, setParams] = useState<Params>(
    () =>
      presets[0]?.params ?? {
        zone: zoneIds[0]!, aduType: types[0]!, houseForm: "DETACHED", sqft: "", houseSqFt: "", houseFootprint: "", lotSqFt: "", lotWidthFt: "",
        stories: "1", heightFt: "", otherSheds: "", bedrooms: "", wholeBasement: false, access: "NONE", ownerOccupied: true, existingBuilding: false, willRent: true,
      },
  );
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "error">("idle");
  const [report, setReport] = useState<GenericAnalysisResponse | null>(null);
  const runId = useRef(0);
  const ids = useId();
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setParams((p) => ({ ...p, [k]: v }));

  const urlRead = useRef(false);
  useEffect(() => {
    setParams((p) => readUrl(r, p));
    urlRead.current = true;
  }, [r]);
  useEffect(() => {
    if (!urlRead.current) return;
    const t = window.setTimeout(() => {
      const url = urlFor(r.jurisdictionId, params, window.location.href);
      url.hash = new URL(window.location.href).hash;
      window.history.replaceState(window.history.state, "", url);
    }, 250);
    return () => window.clearTimeout(t);
  }, [params, r.jurisdictionId]);

  // The inputs of the run on screen, so the shareable link reproduces that report even if the form changed since.
  const [runParams, setRunParams] = useState<Params | null>(null);
  const getShareUrl = () => urlFor(r.jurisdictionId, runParams ?? params, window.location.href).toString();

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
          body: JSON.stringify({ jurisdictionId: r.jurisdictionId, genericInputs: toInputs(r.jurisdictionId, p) }),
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

  // What this place's rules need to know ------------------------------------------------------
  const zone = r.zones[params.zone] ?? r.zones[zoneIds[0]!]!;
  const zones = Object.values(r.zones);
  const ab = r.accessoryBuilding;
  const fa = r.floorAreaRules;
  const detached = params.aduType !== "ATTACHED";
  const flat = zone.permission?.secondUnitIsPrincipal === true;
  const asksHouseForm = Boolean(r.houseForms) || zones.some((z) => z.rowHouseCoveragePct !== undefined || z.semiDetachedSideSetbackFt !== undefined);
  const maxStories = zone.maxStories ?? ab?.maxStories ?? 2;
  const storyOptions = [
    { value: "1", label: "1 story" },
    ...(maxStories === 1.5 ? [{ value: "1.5", label: "1½ stories" }] : []),
    { value: "2", label: "2 stories" },
  ];
  const asksSheds = detached && Boolean(ab?.combinedFootprintTiers || ab?.maxRearYardCoveragePct);
  const asksFootprint = detached || fa.basis === "HOUSE_FOOTPRINT";
  const accessOptions = accessOptionsFor(r, zone);
  const asksRent = r.licensingAndSequence.steps.some((s) => s.when === "RENTAL") || (r.traps ?? []).some((t) => t.when.includes("RENTAL"));

  // Live limits --------------------------------------------------------------------------------
  const running = phase === "running";
  const unit = toNum(params.sqft);
  const house = toNum(params.houseSqFt);
  const height = toNum(params.heightFt);
  const lot = toNum(params.lotSqFt);
  const footprint = detached ? unit / (toNum(params.stories) || 1) : 0;
  const houseFootprint = toNum(params.houseFootprint) || house / 2;
  const cap = coverageCapFor(zone, params.houseForm);
  const setbacks = accessorySetbacks(zone, height, toNum(params.stories) || 1, params.houseForm);
  const sizeLimit = fa.appliesTo.includes(params.aduType) && !flat && !(params.wholeBasement && fa.wholeBasementAllowed)
    ? floorAreaLimit(r, { aduType: params.aduType, houseSqFt: house }, houseFootprint).limit
    : null;
  const tier = ab?.combinedFootprintTiers?.find((t) => t.upToLotSqFt === null || lot <= t.upToLotSqFt);
  const footprintLimits = [
    accessoryAllowance(r, zone, toNum(params.lotWidthFt), houseFootprint),
    ab?.footprintCeilingPctOfHouse && houseFootprint > 0 ? (ab.footprintCeilingPctOfHouse / 100) * houseFootprint : null,
    tier && lot > 0 ? tier.maxSqFt - toNum(params.otherSheds) : null,
  ].filter((x): x is number => x !== null);
  const meters = [
    ...(sizeLimit !== null && fa.basis !== "HOUSE_FOOTPRINT" ? [{ label: "Unit size", value: unit, limit: Math.floor(sizeLimit), unit: "sq ft" }] : []),
    ...(detached && footprintLimits.length ? [{ label: "Unit footprint", value: Math.round(footprint), limit: Math.max(1, Math.floor(Math.min(...footprintLimits))), unit: "sq ft" }] : []),
    ...(detached && zone.maxHeightFt !== null ? [{ label: "Height", value: height, limit: zone.maxHeightFt, unit: "ft" }] : []),
  ];
  const permission = detached ? (zone.permission?.accessoryBuilding ?? "BY_RIGHT") : (zone.permission?.inDwelling ?? "BY_RIGHT");
  const sources = r.sources ?? r.ordinance.sourceUrls.map((url) => ({ label: r.ordinance.code, url }));

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_24px_48px_-28px_rgba(15,23,42,0.18)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline px-5 py-3.5 sm:px-6">
          <h2 className="text-[15px] font-semibold">{r.jurisdictionName}</h2>
          <p className="text-[13px] text-muted">Rules reviewed {r.ordinance.lastReviewed}</p>
        </div>

        <div className="grid lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
          <section aria-labelledby={`${ids}-s1`} className="border-hairline p-5 sm:p-6 lg:col-span-7 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:border-r">
            <StepHeading n={1} id={`${ids}-s1`} title="Your project" />
            {presets.length ? (
              <div className="mt-4">
                <p className="text-[12.5px] text-muted">Try an example.</p>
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

            <div className="mt-5 grid grid-cols-2 items-end gap-x-3 gap-y-4 sm:gap-x-4">
              <Field label="Zone" className="col-span-2">
                <Segmented name={`${ids}-zone`} ariaLabel="Zone" value={params.zone} options={zoneIds.map((z) => ({ value: z, label: z }))} onChange={(v) => set("zone", v)} mono />
                <p className="mt-1.5 text-[12.5px] leading-snug text-muted" aria-live="polite">
                  {zone.label}. Unit {detached ? "in a separate building" : "in the house"}: {PERMISSION_TEXT[permission]}.
                </p>
              </Field>

              <Field label="Where the unit goes" className="col-span-2">
                <Segmented name={`${ids}-type`} ariaLabel="Where the unit goes" value={params.aduType} options={types.map((t) => ({ value: t, label: r.structureTypes[t]! }))} onChange={(v) => set("aduType", v)} />
              </Field>

              {asksHouseForm ? (
                <Field label="Your house" className="col-span-2">
                  <Segmented name={`${ids}-form`} ariaLabel="Your house" value={params.houseForm} options={HOUSE_FORMS} onChange={(v) => set("houseForm", v)} />
                </Field>
              ) : null}

              <Field label="Unit floor area" htmlFor={`${ids}-sqft`}>
                <NumberInput id={`${ids}-sqft`} value={params.sqft} onChange={(v) => set("sqft", v)} unit="sq ft" />
              </Field>
              <Field label={fa.houseAreaLabel ?? "House floor area"} htmlFor={`${ids}-house`}>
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
                  <Field label="Stories">
                    <Segmented name={`${ids}-stories`} ariaLabel="Stories" value={params.stories} options={storyOptions} onChange={(v) => set("stories", v)} />
                  </Field>
                  <Field label="Height of the unit" htmlFor={`${ids}-height`}>
                    <NumberInput id={`${ids}-height`} value={params.heightFt} onChange={(v) => set("heightFt", v)} unit="ft" />
                  </Field>
                </>
              ) : null}
              {asksFootprint ? (
                <Field label="House footprint (optional)" htmlFor={`${ids}-hfoot`}>
                  <NumberInput id={`${ids}-hfoot`} value={params.houseFootprint} onChange={(v) => set("houseFootprint", v)} unit="sq ft" placeholder={house > 0 ? `${Math.round(house / 2).toLocaleString("en-US")} assumed` : undefined} />
                </Field>
              ) : null}
              {asksSheds ? (
                <Field label="Other sheds and garages (optional)" htmlFor={`${ids}-sheds`}>
                  <NumberInput id={`${ids}-sheds`} value={params.otherSheds} onChange={(v) => set("otherSheds", v)} unit="sq ft" />
                </Field>
              ) : null}
              {r.occupancy?.maxBedrooms !== undefined ? (
                <Field label="Bedrooms in the unit" htmlFor={`${ids}-beds`}>
                  <NumberInput id={`${ids}-beds`} value={params.bedrooms} onChange={(v) => set("bedrooms", v)} unit="" />
                </Field>
              ) : null}
              {detached && accessOptions.length ? (
                <Field label="Permanent way from the unit to a street" htmlFor={`${ids}-access`} className="col-span-2">
                  <select
                    id={`${ids}-access`}
                    value={accessOptions.some((o) => o.id === params.access) ? params.access : "NONE"}
                    onChange={(e) => set("access", e.target.value)}
                    className={inputCls}
                  >
                    {accessOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                    <option value="NONE">None of these</option>
                  </select>
                </Field>
              ) : null}

              <div className="grid gap-3 col-span-2 sm:grid-cols-2 sm:gap-5">
                {r.licensingAndSequence.ownerOccupancyRequired && !flat ? (
                  <Toggle checked={params.ownerOccupied} onChange={(v) => set("ownerOccupied", v)} label="An owner lives in the house or the unit" />
                ) : null}
                {asksRent ? <Toggle checked={params.willRent} onChange={(v) => set("willRent", v)} label="The unit will be rented" /> : null}
                {!detached && fa.wholeBasementAllowed ? (
                  <Toggle checked={params.wholeBasement} onChange={(v) => set("wholeBasement", v)} label="The unit is only in the basement" />
                ) : null}
                {detached && zone.permission?.accessoryBuildingByRightIfBuiltBefore ? (
                  <Toggle
                    checked={params.existingBuilding}
                    onChange={(v) => set("existingBuilding", v)}
                    label={`The building stood before ${zone.permission.accessoryBuildingByRightIfBuiltBefore} and will not grow`}
                  />
                ) : null}
              </div>
            </div>
          </section>

          <div className="border-t border-hairline p-5 sm:p-6 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:border-t-0">
            <h3 className="text-[15px] font-semibold">Your lot</h3>
            <div className="mx-auto mt-4 w-full max-w-[360px] rounded-xl border border-hairline bg-canvas/50 p-4 lg:max-w-none">
              <SitePlan
                zone={params.zone}
                frontSetbackFt={r.drawing?.frontYardFt ?? 20}
                aduType={params.aduType}
                aduSqFt={detached ? footprint : unit}
                primarySqFt={house || 1800}
                houseFootprintSqFt={toNum(params.houseFootprint) || undefined}
                lotSqFt={lot || zone.minLotSqFt || 6000}
                lotWidthFt={toNum(params.lotWidthFt) || undefined}
                sideSetbackFt={params.houseForm === "ROW" ? 0 : setbacks.sideFt}
                rearSetbackFt={setbacks.rearFt}
                maxCoveragePct={cap}
                coverageExcludesUnit={zone.coverageExcludesUnit}
                legacyGarageSetbackFt={0}
              />
              <LimitMeters meters={meters} />
            </div>
          </div>

          <section aria-labelledby={`${ids}-src`} className="border-t border-hairline p-5 sm:p-6 lg:col-span-5 lg:col-start-8 lg:row-start-2">
            <h3 id={`${ids}-src`} className="text-[15px] font-semibold">
              Rules used
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{r.ordinance.code}</p>
            <ul className="mt-3 grid gap-1.5 text-[13px]">
              {sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1.5 text-ink underline decoration-[#CBD5E1] underline-offset-[3px] hover:decoration-ink">
                    {s.label}
                    <ExternalLink className="mt-1 size-3 shrink-0 text-muted" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
            {r.municipalCarveOuts.length ? (
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">Not covered here: {r.municipalCarveOuts.map((c) => c.name).join(", ")}. They run their own zoning.</p>
            ) : null}
            <a href={`/data/rulesets/${r.jurisdictionId}.json`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
              Open the rules file (JSON)
            </a>
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline bg-canvas/60 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <p className="text-[12.5px] text-muted">Results come from the published rules. No AI in this check.</p>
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
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking {r.jurisdictionName} rules…
          </div>
        ) : null}
        {phase === "error" ? (
          <div role="alert" className="rounded-xl border border-block/30 bg-white px-5 py-4 text-[14px] text-ink">
            Could not reach the server. Check your connection and try again.
          </div>
        ) : null}
        {phase === "done" && report ? <ResultsReport key={report.generatedAt} report={genericReportView(report)} getShareUrl={getShareUrl} /> : null}
        {phase === "idle" ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] px-6 py-10 text-center">
            <p className="text-[15px] font-medium">Your results will appear here.</p>
            <p className="mt-1 text-[13.5px] text-muted">Press Check my lot, or try an example.</p>
          </div>
        ) : null}
      </section>
    </>
  );
}
