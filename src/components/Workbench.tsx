"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { ChevronDown, ArrowRight, FileText, FileUp, Loader2, Play, Plus, ScanLine } from "lucide-react";
import { EASE_OUT, PRESS } from "@/lib/motion";
import { scenarioFromSearch, shareUrlFor, writeScenario, type Scenario, type ScenarioRequest } from "@/lib/scenario";
import {
  ADU_TYPE_LABELS,
  MUNICIPALITY_LABELS,
  ZONES,
  type AduType,
  type AnalysisResponse,
  type ExtractResult,
  type Municipality,
  type ZoneId,
} from "@/lib/types";
import { Field, NumberInput, Segmented, StepHeading, Toggle, inputCls } from "./form";
import { SitePlan } from "./SitePlan";
import { AnalysisStepper } from "./AnalysisStepper";
import { OcrBanner } from "./OcrBanner";
import { ResultsReport } from "./ResultsReport";
import { mocoReportView } from "@/lib/reportView";
import { useMode } from "./ModeContext";
import { stateIdOf, type PlaceOption } from "@/lib/places";
import type { Ruleset } from "@/types/ruleset";
import type { StateLaw } from "@/types/stateLaw";
import { GenericWorkbench } from "./GenericWorkbench";
import { StateWorkbench } from "./StateWorkbench";
import { PlacePicker } from "./PlacePicker";
import { SchemaSpecDrawer } from "./SchemaSpecDrawer";

export interface SampleDocMeta {
  id: string;
  shortLabel: string;
  title: string;
  issuer: string;
  pageCount: number;
  charCount: number;
}

export type ZoneGeometry = Record<
  ZoneId,
  { side: number; rear: number; minLot: number; maxCoverage: number; maxHeight: number; estate: boolean; growsWithHeight: boolean }
>;

/** Short fee and cost impact lines shown in the toggle badges (built on the server from the dataset). */
export interface CostHints {
  affordable: string;
  sprinklers: string;
  transit: string;
}

type DocSource = { kind: "sample"; id: string } | { kind: "upload"; extract: ExtractResult };

interface Params {
  municipality: Municipality;
  zone: ZoneId;
  aduType: AduType;
  sqft: string;
  primarySqFt: string;
  lotSqFt: string;
  nearTransit: boolean;
  sprinklersPlanned: boolean;
  existingAdus: string;
  affordable: boolean;
  heightFt: string;
  wallFt: string;
  houseSprinklered: boolean;
  garagePre2012: boolean;
  goal: string;
}

interface Preset {
  label: string;
  docId: string;
  params: Params;
}

const PRESETS: readonly Preset[] = [
  {
    label: "750 sq ft detached ADU in Bethesda (R-60 lot)",
    docId: "zta-26-06",
    params: {
      municipality: "UNINCORPORATED",
      zone: "R-60",
      aduType: "DETACHED",
      sqft: "750",
      primarySqFt: "2200",
      lotSqFt: "7500",
      nearTransit: false,
      sprinklersPlanned: true,
      existingAdus: "0",
      affordable: false,
      heightFt: "20",
      wallFt: "25",
      houseSprinklered: false,
      garagePre2012: false,
      goal: "Build a 750 sq ft one-bedroom cottage in the backyard of our Bethesda home (R-60 lot) for my parents, with an NFPA 13D sprinkler system.",
    },
  },
  {
    label: "Convert existing garage in Silver Spring (no sprinklers)",
    docId: "scanned-variance",
    params: {
      municipality: "UNINCORPORATED",
      zone: "R-60",
      aduType: "GARAGE_CONVERSION",
      sqft: "420",
      primarySqFt: "1800",
      lotSqFt: "6500",
      nearTransit: false,
      sprinklersPlanned: false,
      existingAdus: "0",
      affordable: false,
      heightFt: "",
      wallFt: "",
      houseSprinklered: false,
      garagePre2012: true,
      goal: "Convert our detached 1950s garage in Silver Spring into a studio rental. We were hoping to skip the sprinkler system to keep costs down.",
    },
  },
  {
    label: "Detached backyard cottage inside City of Rockville",
    docId: "zta-26-06",
    params: {
      municipality: "ROCKVILLE",
      zone: "R-90",
      aduType: "DETACHED",
      sqft: "900",
      primarySqFt: "2400",
      lotSqFt: "10000",
      nearTransit: true,
      sprinklersPlanned: true,
      existingAdus: "0",
      affordable: false,
      heightFt: "",
      wallFt: "",
      houseSprinklered: false,
      garagePre2012: false,
      goal: "Build a 900 sq ft detached cottage behind our house in the City of Rockville, near the Rockville Metro station.",
    },
  },
];

const STEP_MS = 450;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const toNum = (s: string) => {
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const DEFAULT_PARAMS: Params = { ...PRESETS[0]!.params, goal: "" };
/** Debounce for URL writes: typing in a number field should not push a history entry per key. */
const URL_SYNC_MS = 250;

const toScenario = (p: Params): Scenario => ({
  municipality: p.municipality,
  zone: p.zone,
  aduType: p.aduType,
  sqft: toNum(p.sqft),
  primarySqFt: toNum(p.primarySqFt),
  lotSqFt: toNum(p.lotSqFt),
  nearTransit: p.nearTransit,
  sprinklersPlanned: p.sprinklersPlanned,
  existingAdus: toNum(p.existingAdus),
  affordable: p.affordable,
  heightFt: toNum(p.heightFt),
  wallFt: toNum(p.wallFt),
  houseSprinklered: p.houseSprinklered,
  garagePre2012: p.garagePre2012,
});

/** Apply the scenario fields that are present; 0 areas become blank fields. */
const withScenario = (p: Params, s: Partial<Scenario>): Params => {
  const area = (n: number | undefined, fallback: string) => (n === undefined ? fallback : n > 0 ? String(n) : "");
  return {
    ...p,
    municipality: s.municipality ?? p.municipality,
    zone: s.zone ?? p.zone,
    aduType: s.aduType ?? p.aduType,
    sqft: area(s.sqft, p.sqft),
    primarySqFt: area(s.primarySqFt, p.primarySqFt),
    lotSqFt: area(s.lotSqFt, p.lotSqFt),
    nearTransit: s.nearTransit ?? p.nearTransit,
    sprinklersPlanned: s.sprinklersPlanned ?? p.sprinklersPlanned,
    existingAdus: s.existingAdus === undefined ? p.existingAdus : String(s.existingAdus),
    affordable: s.affordable ?? p.affordable,
    heightFt: area(s.heightFt, p.heightFt),
    wallFt: area(s.wallFt, p.wallFt),
    houseSprinklered: s.houseSprinklered ?? p.houseSprinklered,
    garagePre2012: s.garagePre2012 ?? p.garagePre2012,
  };
};

const sameScenario = (a: Params, b: Params) => JSON.stringify(toScenario(a)) === JSON.stringify(toScenario(b));

interface MocoWorkbenchProps {
  sampleDocs: SampleDocMeta[];
  zoneGeometry: ZoneGeometry;
  legacyGarageSetbackFt: number;
  costHints: CostHints;
  /** Date the county's rules were last reviewed. */
  reviewed: string;
}

function MocoWorkbench({
  sampleDocs,
  zoneGeometry,
  legacyGarageSetbackFt,
  costHints,
  reviewed,
  pendingScenario,
  onPendingConsumed,
  onOpenPlace,
}: MocoWorkbenchProps & {
  /** Switch to another place, e.g. Rockville's own rules. */
  onOpenPlace: (id: string) => void;
  /** A scenario that arrived while another jurisdiction was on screen; run once on mount. */
  pendingScenario: ScenarioRequest | null;
  onPendingConsumed: () => void;
}) {
  const [doc, setDoc] = useState<DocSource>({ kind: "sample", id: sampleDocs[0]?.id ?? "zta-26-06" });
  const [upload, setUpload] = useState<{ status: "idle" | "reading" | "error"; message?: string }>({ status: "idle" });
  const [dragOver, setDragOver] = useState(false);
  const [params, setParams] = useState<Params>(DEFAULT_PARAMS);
  const [moreOpen, setMoreOpen] = useState(false);
  // The inputs of the run on screen, so "Copy Shareable Link" reproduces that report even if the
  // form has been edited since.
  const [runParams, setRunParams] = useState<Params | null>(null);
  const [fromLink, setFromLink] = useState(false);
  const { subscribeScenario } = useMode();
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "error">("idle");
  const [step, setStep] = useState(0);
  const [report, setReport] = useState<AnalysisResponse | null>(null);
  const [extract, setExtract] = useState<ExtractResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const runId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = useId();

  const set = <K extends keyof Params>(key: K, value: Params[K]) => setParams((p) => ({ ...p, [key]: value }));
  // The goal text a preset wrote. If the user then changes the project by hand and has not edited
  // that text, it no longer describes the project, so it is cleared rather than left to contradict it.
  const [presetGoal, setPresetGoal] = useState<string | null>(null);
  const setProject = <K extends "municipality" | "zone" | "aduType" | "sqft">(key: K, value: Params[K]) =>
    setParams((p) => ({ ...p, [key]: value, goal: presetGoal !== null && p.goal === presetGoal ? "" : p.goal }));

  const readFile = useCallback(async (file: File) => {
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      setUpload({ status: "error", message: "Choose a PDF file." });
      return;
    }
    setUpload({ status: "reading" });
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/extract-pdf", { method: "POST", body });
      const json = (await res.json()) as ExtractResult | { error: string };
      if (!res.ok || "error" in json) {
        setUpload({ status: "error", message: "error" in json ? json.error : "The PDF could not be read." });
        return;
      }
      setDoc({ kind: "upload", extract: json });
      setUpload({ status: "idle" });
    } catch {
      setUpload({ status: "error", message: "Upload failed. Check your connection and try again." });
    }
  }, []);

  const run = async (p: Params, source: DocSource) => {
    const id = ++runId.current;
    setRunParams(p);
    setPhase("running");
    setRunError(null);
    setReport(null);
    setStep(0);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("results")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });

    const ticker = window.setInterval(() => setStep((s) => Math.min(s + 1, 2)), STEP_MS);
    try {
      const work = (async () => {
        let ex: ExtractResult;
        if (source.kind === "upload") {
          ex = source.extract;
        } else {
          const res = await fetch("/api/extract-pdf", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sampleDocId: source.id }),
          });
          if (!res.ok) throw new Error("extract");
          ex = (await res.json()) as ExtractResult;
        }
        if (id === runId.current) setExtract(ex);
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentText: ex.text,
            documentTitle: ex.title,
            userGoal: p.goal,
            structuredInputs: {
              municipality: p.municipality,
              zone: p.zone,
              aduType: p.aduType,
              sqft: toNum(p.sqft),
              primaryDwellingSqFt: toNum(p.primarySqFt),
              lotSizeSqFt: toNum(p.lotSqFt),
              nearTransit: p.nearTransit,
              sprinklersPlanned: p.sprinklersPlanned,
              existingAdusOwned: toNum(p.existingAdus),
              affordableCommitment: p.affordable,
              aduHeightFt: toNum(p.heightFt),
              aduLongestWallFt: toNum(p.wallFt),
              houseSprinklered: p.houseSprinklered,
              garageBuiltBefore2012: p.garagePre2012,
            },
          }),
        });
        if (!res.ok) throw new Error("analyze");
        return (await res.json()) as AnalysisResponse;
      })();
      const [result] = await Promise.all([work, wait(STEP_MS * 3)]);
      if (id !== runId.current) return;
      setReport(result);
      setPhase("done");
    } catch {
      if (id !== runId.current) return;
      setRunError("Could not reach the server. Check your connection and try again.");
      setPhase("error");
    } finally {
      window.clearInterval(ticker);
    }
  };

  /** Fill the whole form (goal text included), switch to a sample document and run. */
  const applyScenario = (next: Params, docId: string) => {
    const source: DocSource = { kind: "sample", id: docId };
    setParams(next);
    setPresetGoal(next.goal);
    setDoc(source);
    setUpload({ status: "idle" });
    void run(next, source);
  };
  const applyPreset = (preset: Preset) => applyScenario(preset.params, preset.docId);

  // Scenarios handed over from elsewhere on the page (the precedents archive). The handler lives
  // in a ref so the subscription is made once and always sees the current render's functions.
  const onScenario = useRef<(req: ScenarioRequest) => void>(() => {});
  useEffect(() => {
    onScenario.current = (req) => applyScenario(withScenario({ ...DEFAULT_PARAMS, goal: req.goal }, req.scenario), req.docId);
  });
  useEffect(() => subscribeScenario((req) => onScenario.current(req)), [subscribeScenario]);
  useEffect(() => {
    if (!pendingScenario) return;
    onScenario.current(pendingScenario);
    onPendingConsumed();
  }, [pendingScenario, onPendingConsumed]);

  // Shareable links: read ?zone=R-60&sqft=750… once on load, then keep the URL in step with the
  // form. The URL is left alone until the form differs from the defaults, so a plain visit keeps
  // a clean address.
  const urlRead = useRef(false);
  useEffect(() => {
    const fromUrl = scenarioFromSearch(window.location.search);
    if (Object.keys(fromUrl).length) {
      setParams((p) => withScenario(p, fromUrl));
      setFromLink(true);
    }
    urlRead.current = true;
  }, []);
  useEffect(() => {
    if (!urlRead.current) return;
    const url = new URL(window.location.href);
    const hasKeys = url.searchParams.has("zone");
    if (!hasKeys && sameScenario(params, DEFAULT_PARAMS)) return;
    const t = window.setTimeout(() => {
      writeScenario(url.searchParams, toScenario(params));
      window.history.replaceState(window.history.state, "", url);
    }, URL_SYNC_MS);
    return () => window.clearTimeout(t);
  }, [params]);

  const getShareUrl = () => shareUrlFor(toScenario(runParams ?? params), window.location.href);

  const geometry = zoneGeometry[params.zone];
  // Same rule as requiredSetbacks() in the engine: +2 ft per foot over 15 ft tall, +2 ft per 2 ft of wall past 24 ft.
  const planH = toNum(params.heightFt);
  const planW = toNum(params.wallFt) || Math.sqrt(planH > 15 ? toNum(params.sqft) / 2 : toNum(params.sqft));
  const setbackExtra =
    params.aduType === "ATTACHED" || !geometry.growsWithHeight || (params.aduType === "GARAGE_CONVERSION" && params.garagePre2012)
      ? 0
      : (planH > 15 ? Math.ceil((planH - 15) * 2) : 0) + (planW > 24 ? Math.ceil((planW - 24) / 2) * 2 : 0);
  const activeSample = doc.kind === "sample" ? sampleDocs.find((d) => d.id === doc.id) : undefined;
  const docMeta =
    doc.kind === "upload"
      ? { title: doc.extract.title, pages: doc.extract.pageCount, chars: doc.extract.charCount, issuer: "Uploaded PDF" }
      : activeSample
        ? { title: activeSample.title, pages: activeSample.pageCount, chars: activeSample.charCount, issuer: activeSample.issuer }
        : null;
  const lowText = docMeta ? docMeta.chars < 100 : false;
  const running = phase === "running";

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_24px_48px_-28px_rgba(15,23,42,0.18)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline px-5 py-3.5 sm:px-6">
          <h2 className="text-[15px] font-semibold">Montgomery County, MD</h2>
          <p className="text-[13px] text-muted">Rules reviewed {reviewed}</p>
        </div>

        <div className="grid lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
          <section aria-labelledby={`${ids}-s2`} className="border-hairline p-5 sm:p-6 lg:col-span-7 lg:row-span-2 lg:border-r">
            <StepHeading n={1} id={`${ids}-s2`} title="Your project" />

            <div className="mt-4">
              <p className="text-[12.5px] text-muted">Try an example.</p>
              <div className="mt-2 grid gap-1.5">
                {PRESETS.map((preset) => (
                  <motion.button
                    key={preset.label}
                    type="button"
                    disabled={running}
                    onClick={() => applyPreset(preset)}
                    {...(running ? {} : PRESS)}
                    className="group flex items-center gap-2.5 rounded-lg border border-hairline px-3 py-2 text-left text-[13px] text-ink-2 transition-colors hover:border-ink/35 hover:text-ink disabled:opacity-60"
                  >
                    <Play className="size-3.5 shrink-0 text-muted transition-colors group-hover:text-pass" aria-hidden />
                    {preset.label}
                  </motion.button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Jurisdiction" htmlFor={`${ids}-muni`} className="sm:col-span-2">
                <select
                  id={`${ids}-muni`}
                  value={params.municipality}
                  onChange={(e) => setProject("municipality", e.target.value as Municipality)}
                  className={inputCls}
                >
                  {(Object.keys(MUNICIPALITY_LABELS) as Municipality[]).map((m) => (
                    <option key={m} value={m}>
                      {MUNICIPALITY_LABELS[m]}
                    </option>
                  ))}
                </select>
                {params.municipality === "ROCKVILLE" || params.municipality === "GAITHERSBURG" ? (
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2">
                    This city runs its own zoning.
                    <button
                      type="button"
                      onClick={() => onOpenPlace(params.municipality === "ROCKVILLE" ? "md-rockville" : "state-md")}
                      className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-[3px]"
                    >
                      {params.municipality === "ROCKVILLE" ? "Open the Rockville check" : "Open Maryland's state law check"}
                      <ArrowRight className="size-3.5" aria-hidden />
                    </button>
                  </p>
                ) : null}
              </Field>

              <Field label="Zoning district" className="sm:col-span-2">
                <Segmented
                  name={`${ids}-zone`}
                  value={params.zone}
                  options={ZONES.map((z) => ({ value: z, label: z }))}
                  onChange={(v) => setProject("zone", v)}
                  mono
                  grid
                />
                <p className="mt-1.5 font-mono text-[11.5px] leading-snug text-muted tabular" aria-live="polite">
                  {params.zone}: min lot {geometry.minLot.toLocaleString("en-US")} sq ft · coverage {geometry.maxCoverage}% · accessory
                  setbacks from {geometry.side}′ side / {geometry.rear}′ rear{geometry.growsWithHeight ? ", more if over 15′ tall or 24′ long" : ""} ·
                  height {geometry.maxHeight}′{geometry.estate ? " · well & septic check" : ""}
                </p>
              </Field>

              <Field label="Proposed ADU floor area" htmlFor={`${ids}-sqft`}>
                <NumberInput id={`${ids}-sqft`} value={params.sqft} onChange={(v) => setProject("sqft", v)} unit="sq ft" />
              </Field>

              <Field label="Structure type" className="sm:col-span-2">
                <Segmented
                  name={`${ids}-type`}
                  value={params.aduType}
                  options={(Object.keys(ADU_TYPE_LABELS) as AduType[]).map((t) => ({ value: t, label: ADU_TYPE_LABELS[t] }))}
                  onChange={(v) => setProject("aduType", v)}
                />
              </Field>

              {params.aduType !== "ATTACHED" ? (
                <>
                  <Field label="ADU height, to the top of the roof" htmlFor={`${ids}-height`}>
                    <NumberInput id={`${ids}-height`} value={params.heightFt} onChange={(v) => set("heightFt", v)} unit="ft" />
                  </Field>
                  <Field label="Longest wall along a side or rear lot line" htmlFor={`${ids}-wall`}>
                    <NumberInput id={`${ids}-wall`} value={params.wallFt} onChange={(v) => set("wallFt", v)} unit="ft" />
                  </Field>
                  <p className="-mt-2 text-[12px] leading-snug text-muted sm:col-span-2">
                    Setbacks grow with height and wall length. Leave blank if unsure.
                  </p>
                </>
              ) : null}

              <Field label="Main house floor area" htmlFor={`${ids}-primary`}>
                <NumberInput id={`${ids}-primary`} value={params.primarySqFt} onChange={(v) => set("primarySqFt", v)} unit="sq ft" />
              </Field>
              <Field label="Lot size" htmlFor={`${ids}-lot`}>
                <NumberInput id={`${ids}-lot`} value={params.lotSqFt} onChange={(v) => set("lotSqFt", v)} unit="sq ft" />
              </Field>

              <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2 sm:gap-5">
                <Toggle
                  checked={params.nearTransit}
                  onChange={(v) => set("nearTransit", v)}
                  label="Within 1 mile of a Metrorail, Purple Line or MARC station"
                  badge={costHints.transit}
                />
                <Toggle
                  checked={params.sprinklersPlanned}
                  onChange={(v) => set("sprinklersPlanned", v)}
                  label="NFPA 13D sprinklers planned"
                  badge={costHints.sprinklers}
                  badgeTone="cost"
                />
              </div>

              {params.aduType === "ATTACHED" ? (
                <div className="sm:col-span-2">
                  <Toggle checked={params.houseSprinklered} onChange={(v) => set("houseSprinklered", v)} label="The house already has sprinklers" />
                </div>
              ) : null}
              {params.aduType === "GARAGE_CONVERSION" ? (
                <div className="sm:col-span-2">
                  <Toggle
                    checked={params.garagePre2012}
                    onChange={(v) => set("garagePre2012", v)}
                    label="Garage was legally built before May 31, 2012"
                  />
                </div>
              ) : null}

              <details
                className="group/more rounded-lg border border-hairline sm:col-span-2"
                // Stays open while it holds a value that changes the result, so nothing set is hidden.
                open={moreOpen || params.affordable || toNum(params.existingAdus) > 0}
                onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}
              >
                <summary className="cursor-pointer px-3.5 py-2.5 text-[13px] font-medium text-ink-2 hover:text-ink">
                  More details (optional): other ADUs you own, affordable rent, your goal
                </summary>
                <div className="grid gap-4 border-t border-hairline p-3.5 sm:grid-cols-2">
              <Field label="ADUs you already own in the county" htmlFor={`${ids}-owned`}>
                <NumberInput id={`${ids}-owned`} value={params.existingAdus} onChange={(v) => set("existingAdus", v)} unit="units" />
              </Field>
              <div className="flex items-end pb-1">
                <Toggle
                  checked={params.affordable}
                  onChange={(v) => set("affordable", v)}
                  label="Affordable ADU (≤65% AMI for 10 yrs; waives DHCA/DPS fees once Bill 41-26 takes effect)"
                  badge={costHints.affordable}
                />
              </div>

              <Field label="Your goal, in plain English" htmlFor={`${ids}-goal`} className="sm:col-span-2">
                <textarea
                  id={`${ids}-goal`}
                  rows={3}
                  value={params.goal}
                  onChange={(e) => set("goal", e.target.value)}
                  placeholder="For example: rent a basement apartment to a grad student while we live upstairs."
                  className={`${inputCls} h-auto resize-y py-2 leading-relaxed`}
                />
              </Field>
                </div>
              </details>
            </div>
          </section>

          <div className="border-t border-hairline p-5 sm:p-6 lg:col-span-5 lg:border-t-0">
            <h3 className="mb-3 text-[15px] font-semibold">Your lot</h3>
            <div className="mx-auto w-full max-w-[360px] rounded-xl border border-hairline bg-canvas/50 p-4 lg:max-w-none">
              <SitePlan
                zone={params.zone}
                aduType={params.aduType}
                aduSqFt={toNum(params.sqft)}
                primarySqFt={toNum(params.primarySqFt) || 2000}
                lotSqFt={toNum(params.lotSqFt) || geometry.minLot}
                sideSetbackFt={geometry.side + setbackExtra}
                rearSetbackFt={geometry.rear + setbackExtra}
                maxCoveragePct={geometry.maxCoverage}
                legacyGarageSetbackFt={legacyGarageSetbackFt}
              />
            </div>
          </div>

          {/* Optional document: only the AI summary reads it, so it comes last and stays closed. */}
          <details className="group/doc border-t border-hairline p-5 sm:p-6 lg:col-span-5 lg:self-start">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
              Add a document (optional)
              <ChevronDown className="ml-auto size-4 text-muted transition-transform duration-150 group-open/doc:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 text-[13px] text-ink-2">Only the written summary uses it. The check does not.</p>
            <LayoutGroup id="docs">
              <div className="mt-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Built-in Montgomery County documents">
                {sampleDocs.map((d) => {
                  const active = doc.kind === "sample" && doc.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setDoc({ kind: "sample", id: d.id });
                        setUpload({ status: "idle" });
                      }}
                      className={`relative isolate rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
                        active ? "text-white" : "text-ink-2 hover:text-ink"
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="activeDocPill"
                          className="absolute inset-0 -z-10 rounded-full bg-ink"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      ) : (
                        <span className="absolute inset-0 -z-10 rounded-full border border-hairline" />
                      )}
                      {d.id === "scanned-variance" ? (
                        <ScanLine className="mr-1.5 inline size-3.5 -translate-y-px" aria-hidden />
                      ) : (
                        <FileText className="mr-1.5 inline size-3.5 -translate-y-px" aria-hidden />
                      )}
                      {d.shortLabel}
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>

            <motion.div
              onDragEnter={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file) void readFile(file);
              }}
              animate={{ scale: dragOver ? 1.015 : 1 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className={`mt-4 rounded-xl border border-dashed px-4 py-5 text-center transition-colors duration-[180ms] ${
                dragOver ? "border-ink bg-canvas" : doc.kind === "upload" ? "border-ink/40 bg-canvas/60" : "border-[#CBD5E1]"
              }`}
            >
              <FileUp className="mx-auto size-5 text-muted" aria-hidden />
              <p className="mt-2 text-[13px] text-ink-2">
                Drop a county PDF here, or{" "}
                <button type="button" className="font-medium text-ink underline underline-offset-2" onClick={() => fileInput.current?.click()}>
                  choose a file
                </button>
              </p>
              <p className="mt-1 text-[12px] text-muted">Up to 4 MB. Text is read on the server and not stored.</p>
              <input
                ref={fileInput}
                type="file"
                aria-label="Upload a PDF"
                accept="application/pdf,.pdf"
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void readFile(file);
                  e.target.value = "";
                }}
              />
              {upload.status === "reading" ? (
                <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-ink-2">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> Reading text layer…
                </p>
              ) : upload.status === "error" ? (
                <p className="mt-2 text-[12.5px] font-medium text-block" role="alert">
                  {upload.message}
                </p>
              ) : null}
            </motion.div>

            {docMeta ? (
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[12.5px]">
                <dt className="text-muted">Document</dt>
                <dd className="font-medium text-ink">{docMeta.title}</dd>
                <dt className="text-muted">Issuer</dt>
                <dd className="text-ink-2">{docMeta.issuer}</dd>
                <dt className="text-muted">Text layer</dt>
                <dd className="font-mono text-ink-2 tabular">
                  {docMeta.pages} pp, {docMeta.chars.toLocaleString("en-US")} chars
                  {lowText ? <span className="ml-2 rounded bg-warn/10 px-1.5 py-0.5 text-[11px] font-medium text-[#B45309]">needs OCR</span> : null}
                </dd>
              </dl>
            ) : null}
          </details>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline bg-canvas/60 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <p className="text-[12.5px] text-muted">
            Results come from the published rules. AI may reword the summary, never the result.
          </p>
          <motion.button
            type="button"
            disabled={running}
            onClick={() => void run(params, doc)}
            {...(running ? {} : PRESS)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-ink px-5 text-[14px] font-semibold text-white transition-colors hover:bg-ink-2 disabled:opacity-70 sm:ml-auto"
          >
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {running ? "Checking" : "Check my lot"}
          </motion.button>
        </div>
      </div>

      {/* Results ---------------------------------------------------------------- */}
      <section id="results" aria-label="Diagnostic results" aria-live="polite" className="mt-10 scroll-mt-24">
        <AnimatePresence initial={false}>
          {extract?.needsLocalOCR && phase !== "idle" ? <OcrBanner key="ocr" charCount={extract.charCount} pageCount={extract.pageCount} /> : null}
        </AnimatePresence>
        {running ? <AnalysisStepper step={step} /> : null}
        {phase === "error" && runError ? (
          <div role="alert" className="rounded-xl border border-block/30 bg-white px-5 py-4 text-[14px] text-ink">
            {runError}
          </div>
        ) : null}
        {phase === "done" && report ? <ResultsReport key={report.generatedAt} report={mocoReportView(report)} getShareUrl={getShareUrl} /> : null}
        {phase === "idle" ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] px-6 py-10 text-center">
            {fromLink ? (
              <>
                <p className="text-[15px] font-medium">Project loaded from a shared link.</p>
                <p className="mt-1 text-[13.5px] text-muted">Check the numbers, then press Check my lot.</p>
              </>
            ) : (
              <>
                <p className="text-[15px] font-medium">Your results will appear here.</p>
                <p className="mt-1 text-[13.5px] text-muted">Press Check my lot, or try an example.</p>
              </>
            )}
          </div>
        ) : null}
      </section>
    </>
  );
}

const MOCO_ID = "md-montgomery-county";

type Loaded = { id: string; ruleset: Ruleset } | { id: string; law: StateLaw };

/** One request per place, shared by hover previews and the switch itself. */
const cache = new Map<string, Promise<Loaded>>();
function loadPlace(place: PlaceOption): Promise<Loaded> {
  const hit = cache.get(place.id);
  if (hit) return hit;
  const p = fetch(place.dataUrl).then(async (res) => {
    if (!res.ok) throw new Error(`${place.dataUrl} ${res.status}`);
    const json: unknown = await res.json();
    return place.kind === "STATE" ? { id: place.id, law: json as StateLaw } : { id: place.id, ruleset: json as Ruleset };
  });
  p.catch(() => cache.delete(place.id));
  cache.set(place.id, p);
  return p;
}

/**
 * The workbench: a place picker over three checks. Montgomery County keeps its document-driven
 * benchmark workbench; other local rulebooks run the generic engine; states run the state-law
 * check. A place's rules load when it is picked. The choice lives in ?ruleset= or ?state=, and
 * switching clears the other place's keys so a link always describes one place.
 */
export function Workbench({ places, ...moco }: MocoWorkbenchProps & { places: PlaceOption[] }) {
  const [active, setActive] = useState(MOCO_ID);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [specOpen, setSpecOpen] = useState(false);
  const [pending, setPending] = useState<ScenarioRequest | null>(null);
  const { subscribeScenario, setJurisdiction, subscribePlace } = useMode();

  // The header pill, the dataset viewer and the map follow the place on screen.
  useEffect(() => {
    const o = places.find((x) => x.id === active);
    if (o) setJurisdiction({ id: o.id, label: o.label, shortLabel: o.shortLabel, datasetUrl: o.dataUrl });
  }, [active, places, setJurisdiction]);

  const fetchActive = useCallback(
    (id: string) => {
      const place = places.find((p) => p.id === id);
      if (!place || id === MOCO_ID) return;
      setFailed(false);
      loadPlace(place).then(setLoaded, () => setFailed(true));
    },
    [places],
  );

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const want = q.get("state") ? `state-${q.get("state")}` : q.get("ruleset");
    if (want && want !== MOCO_ID && places.some((p) => p.id === want)) {
      setActive(want);
      fetchActive(want);
    } else {
      document.documentElement.removeAttribute("data-linked-place");
    }
  }, [places, fetchActive]);

  useEffect(() => {
    if (active !== MOCO_ID) document.documentElement.removeAttribute("data-linked-place");
  }, [active]);

  const clearUrl = (id: string) => {
    const url = new URL(window.location.href);
    for (const k of Array.from(url.searchParams.keys())) url.searchParams.delete(k);
    const st = stateIdOf(id);
    if (st) url.searchParams.set("state", st);
    else if (id !== MOCO_ID) url.searchParams.set("ruleset", id);
    window.history.replaceState(window.history.state, "", url);
  };
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });
  const switchTo = useCallback(
    (id: string) => {
      if (id === activeRef.current) return;
      clearUrl(id);
      setActive(id);
      fetchActive(id);
    },
    [fetchActive],
  );
  useEffect(() => subscribePlace(switchTo), [subscribePlace, switchTo]);

  // Board rulings are Montgomery County scenarios. If one is loaded while another place is on
  // screen, switch back and hand it to the county workbench once it has mounted.
  useEffect(
    () =>
      subscribeScenario((req) => {
        if (activeRef.current === MOCO_ID) return;
        clearUrl(MOCO_ID);
        setPending(req);
        setActive(MOCO_ID);
      }),
    [subscribeScenario],
  );
  const consumed = useCallback(() => setPending(null), []);

  const place = places.find((p) => p.id === active);
  const ready = loaded?.id === active ? loaded : null;

  return (
    <div className="grid gap-4 [&>*]:min-w-0">
      <div className="flex flex-col gap-3 rounded-2xl border border-hairline bg-card px-4 py-4 sm:flex-row sm:items-end sm:px-5" data-print="hide" data-testid="jurisdiction-switcher">
        <PlacePicker
          places={places}
          value={active}
          onSelect={switchTo}
          onPreview={(id) => {
            const p = places.find((x) => x.id === id);
            if (p && id !== MOCO_ID) loadPlace(p).catch(() => {});
          }}
        />
        <button
          type="button"
          onClick={() => setSpecOpen(true)}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl border border-hairline px-4 text-[13.5px] font-medium text-ink-2 transition-colors hover:border-ink/40 hover:text-ink"
        >
          <Plus className="size-4" aria-hidden />
          Add a place
        </button>
      </div>

      {active === MOCO_ID ? (
        <div data-first-place className="grid gap-4 [&>*]:min-w-0">
          <MocoWorkbench {...moco} pendingScenario={pending} onPendingConsumed={consumed} onOpenPlace={switchTo} />
        </div>
      ) : ready && "law" in ready ? (
        <StateWorkbench key={active} law={ready.law} />
      ) : ready ? (
        <GenericWorkbench key={active} ruleset={ready.ruleset} />
      ) : failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-block/30 bg-card px-5 py-6 text-[14px]">
          Could not load the rules for {place?.label}.
          <button type="button" onClick={() => fetchActive(active)} className="font-medium underline underline-offset-2">
            Try again
          </button>
        </div>
      ) : (
        <div className="grid min-h-[520px] place-items-center rounded-2xl border border-hairline bg-card text-[14px] text-ink-2" role="status">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Loading {place?.label}
          </span>
        </div>
      )}

      <SchemaSpecDrawer open={specOpen} onClose={() => setSpecOpen(false)} />
    </div>
  );
}
