"use client";

import { useEffect, useId, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ExternalLink, Loader2, Play } from "lucide-react";
import { holds } from "@/lib/engine/stateLaw";
import { PRESS } from "@/lib/motion";
import { stateReportView } from "@/lib/reportView";
import type { StateAnalysisResponse } from "@/lib/types";
import { STATE_UNIT_LABELS, type StateInputs, type StateLaw, type StateUnitKind, type StateWhen } from "@/types/stateLaw";
import { Field, NumberInput, Segmented, StepHeading, Toggle, inputCls } from "./form";
import { ResultsReport } from "./ResultsReport";

/** The statewide check: which parts of a plan a state ADU law protects from a local "no". */

interface Params {
  place: string;
  kind: StateUnitKind;
  sqft: string;
  house: string;
  lot: string;
  bedrooms: string;
  height: string;
  setback: string;
  already: string;
  transit: boolean;
  owner: boolean;
  septic: boolean;
  hoa: boolean;
  historic: boolean;
}

const STEP_MS = 320;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const toNum = (s: string) => {
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const text = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

function fromInputs(law: StateLaw, i: Partial<StateInputs>): Params {
  return {
    place: i.place ?? law.scope.options[0]!.id,
    kind: i.kind ?? law.kinds[0]!,
    sqft: text(i.aduSqFt),
    house: text(i.houseSqFt),
    lot: text(i.lotSqFt),
    bedrooms: text(i.bedrooms ?? 1),
    height: text(i.heightFt),
    setback: text(i.setbackFt),
    already: text(i.adusAlready ?? 0),
    transit: i.nearTransit ?? false,
    owner: i.ownerHome ?? true,
    septic: i.septic ?? false,
    hoa: i.hoa ?? false,
    historic: i.historic ?? false,
  };
}

function toInputs(law: StateLaw, p: Params): StateInputs {
  return {
    stateId: law.id,
    place: p.place,
    kind: p.kind,
    aduSqFt: toNum(p.sqft),
    houseSqFt: toNum(p.house),
    lotSqFt: toNum(p.lot),
    bedrooms: toNum(p.bedrooms),
    heightFt: toNum(p.height),
    setbackFt: p.setback.trim() === "" ? null : toNum(p.setback),
    adusAlready: toNum(p.already),
    nearTransit: p.transit,
    ownerHome: p.owner,
    septic: p.septic,
    hoa: p.hoa,
    historic: p.historic,
  };
}

/** Which questions this law's lines depend on, so nothing irrelevant is asked. */
function asks(law: StateLaw) {
  const uses = (f: (w: StateWhen) => boolean) => law.rules.some((r) => r.when && f(r.when));
  const test = (t: string) => law.rules.some((r) => r.test?.type === t);
  return {
    lot: test("MIN_LOT") || uses((w) => w.lotUnderSqFt !== undefined || w.lotAtLeastSqFt !== undefined),
    bedrooms: uses((w) => w.bedroomsAtMost !== undefined || w.bedroomsAtLeast !== undefined),
    height: test("MAX_HEIGHT"),
    setback: test("MIN_SETBACK"),
    already: test("MAX_UNITS"),
    transit: uses((w) => w.nearTransit !== undefined),
    owner: test("OWNER_HOME") || uses((w) => w.ownerHome !== undefined),
    septic: uses((w) => w.septic !== undefined),
    hoa: uses((w) => w.hoa !== undefined),
    historic: uses((w) => w.historic !== undefined),
  };
}

const NUM_KEYS = { sqft: "sqft", house: "houseSqft", lot: "lotSqft", bedrooms: "bedrooms", height: "heightFt", setback: "setbackFt", already: "adus" } as const;
const BOOL_KEYS = { transit: "transit", owner: "owner", septic: "septic", hoa: "hoa", historic: "historic" } as const;

function urlFor(law: StateLaw, p: Params, href: string): URL {
  const url = new URL(href);
  for (const k of Array.from(url.searchParams.keys())) url.searchParams.delete(k);
  url.hash = "";
  url.searchParams.set("state", law.id);
  url.searchParams.set("where", p.place);
  url.searchParams.set("unit", p.kind.toLowerCase());
  for (const [k, q] of Object.entries(NUM_KEYS)) {
    const v = p[k as keyof typeof NUM_KEYS];
    if (v.trim() !== "") url.searchParams.set(q, String(toNum(v)));
  }
  for (const [k, q] of Object.entries(BOOL_KEYS)) url.searchParams.set(q, p[k as keyof typeof BOOL_KEYS] ? "1" : "0");
  return url;
}

function readUrl(law: StateLaw, base: Params): Params {
  const q = new URLSearchParams(window.location.search);
  if (q.get("state") !== law.id || !q.has("where")) return base;
  const next = { ...base };
  if (law.scope.options.some((o) => o.id === q.get("where"))) next.place = q.get("where")!;
  const kind = (q.get("unit") ?? "").toUpperCase() as StateUnitKind;
  if (law.kinds.includes(kind)) next.kind = kind;
  for (const [k, name] of Object.entries(NUM_KEYS)) {
    const v = q.get(name);
    next[k as keyof typeof NUM_KEYS] = v !== null && /^\d{1,8}(\.\d{1,2})?$/.test(v) ? v : "";
  }
  for (const [k, name] of Object.entries(BOOL_KEYS)) if (q.has(name)) next[k as keyof typeof BOOL_KEYS] = q.get(name) === "1";
  return next;
}

export function StateWorkbench({ law }: { law: StateLaw }) {
  const [params, setParams] = useState<Params>(() => fromInputs(law, law.presets[0]?.inputs ?? {}));
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "error">("idle");
  const [report, setReport] = useState<StateAnalysisResponse | null>(null);
  const [runParams, setRunParams] = useState<Params | null>(null);
  const runId = useRef(0);
  const ids = useId();
  const need = asks(law);
  const running = phase === "running";
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setParams((p) => ({ ...p, [k]: v }));

  const urlRead = useRef(false);
  useEffect(() => {
    setParams((p) => readUrl(law, p));
    urlRead.current = true;
  }, [law]);
  useEffect(() => {
    if (!urlRead.current) return;
    const t = window.setTimeout(() => {
      const url = urlFor(law, params, window.location.href);
      url.hash = new URL(window.location.href).hash;
      window.history.replaceState(window.history.state, "", url);
    }, 250);
    return () => window.clearTimeout(t);
  }, [params, law]);

  const run = async (p: Params) => {
    const id = ++runId.current;
    setRunParams(p);
    setPhase("running");
    setReport(null);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("results")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    try {
      const [res] = await Promise.all([
        fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stateId: law.id, stateInputs: toInputs(law, p) }) }),
        wait(STEP_MS),
      ]);
      if (!res.ok) throw new Error("analyze");
      const json = (await res.json()) as StateAnalysisResponse;
      if (id !== runId.current) return;
      setReport(json);
      setPhase("done");
    } catch {
      if (id === runId.current) setPhase("error");
    }
  };

  const place = law.scope.options.find((o) => o.id === params.place) ?? law.scope.options[0]!;

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04),0_24px_48px_-28px_rgba(15,23,42,0.18)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline px-5 py-3.5 sm:px-6">
          <h2 className="text-[15px] font-semibold">{law.name}: statewide check</h2>
          <p className="text-[13px] text-muted">Law reviewed {law.law.lastReviewed}</p>
        </div>
        <p className="border-b border-hairline bg-[#FFFBEB] px-5 py-2.5 text-[13px] leading-snug text-ink-2 sm:px-6" data-testid="state-note">
          This shows what state law stops a city from refusing. Your city&apos;s own zoning numbers are not included.
        </p>

        <div className="grid lg:grid-cols-12">
          <section aria-labelledby={`${ids}-s1`} className="border-hairline p-5 sm:p-6 lg:col-span-7 lg:border-r">
            <StepHeading n={1} id={`${ids}-s1`} title="Your project" />
            <div className="mt-4">
              <p className="text-[12.5px] text-muted">Try an example.</p>
              <div className="mt-2 grid gap-1.5">
                {law.presets.map((preset) => (
                  <motion.button
                    key={preset.label}
                    type="button"
                    disabled={running}
                    onClick={() => {
                      const next = fromInputs(law, preset.inputs);
                      setParams(next);
                      void run(next);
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

            <div className="mt-5 grid grid-cols-2 items-end gap-x-3 gap-y-4 sm:gap-x-4">
              <Field label={law.scope.question} htmlFor={`${ids}-place`} className="col-span-2">
                <select id={`${ids}-place`} value={params.place} onChange={(e) => set("place", e.target.value)} className={inputCls}>
                  {law.scope.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {place.note ? (
                  <p className="mt-1.5 text-[12.5px] leading-snug text-muted" aria-live="polite">
                    {place.note}
                  </p>
                ) : null}
              </Field>
              <Field label="What you want to add" className="col-span-2">
                <Segmented
                  name={`${ids}-kind`}
                  ariaLabel="What you want to add"
                  value={params.kind}
                  options={law.kinds.map((k) => ({ value: k, label: STATE_UNIT_LABELS[k] }))}
                  onChange={(v) => set("kind", v)}
                />
              </Field>
              <Field label="Unit floor area" htmlFor={`${ids}-sqft`}>
                <NumberInput id={`${ids}-sqft`} value={params.sqft} onChange={(v) => set("sqft", v)} unit="sq ft" />
              </Field>
              <Field label="House floor area" htmlFor={`${ids}-house`}>
                <NumberInput id={`${ids}-house`} value={params.house} onChange={(v) => set("house", v)} unit="sq ft" />
              </Field>
              {need.lot ? (
                <Field label="Lot area" htmlFor={`${ids}-lot`}>
                  <NumberInput id={`${ids}-lot`} value={params.lot} onChange={(v) => set("lot", v)} unit="sq ft" />
                </Field>
              ) : null}
              {need.bedrooms ? (
                <Field label="Bedrooms (0 for a studio)" htmlFor={`${ids}-beds`}>
                  <NumberInput id={`${ids}-beds`} value={params.bedrooms} onChange={(v) => set("bedrooms", v)} unit="" />
                </Field>
              ) : null}
              {need.height ? (
                <Field label="Height" htmlFor={`${ids}-height`}>
                  <NumberInput id={`${ids}-height`} value={params.height} onChange={(v) => set("height", v)} unit="ft" />
                </Field>
              ) : null}
              {need.setback && params.kind !== "INSIDE" ? (
                <Field label="Distance to the nearest side or rear line" htmlFor={`${ids}-setback`}>
                  <NumberInput id={`${ids}-setback`} value={params.setback} onChange={(v) => set("setback", v)} unit="ft" />
                </Field>
              ) : null}
              {need.already ? (
                <Field label="ADUs already on the lot" htmlFor={`${ids}-already`}>
                  <NumberInput id={`${ids}-already`} value={params.already} onChange={(v) => set("already", v)} unit="" />
                </Field>
              ) : null}
              <div className="grid gap-3 col-span-2 sm:grid-cols-2 sm:gap-x-5">
                {need.owner ? <Toggle checked={params.owner} onChange={(v) => set("owner", v)} label="An owner lives on the lot" /> : null}
                {need.transit ? <Toggle checked={params.transit} onChange={(v) => set("transit", v)} label="Within a half-mile walk of major transit" /> : null}
                {need.septic ? <Toggle checked={params.septic} onChange={(v) => set("septic", v)} label="The house uses a septic system" /> : null}
                {need.hoa ? <Toggle checked={params.hoa} onChange={(v) => set("hoa", v)} label="The lot is in an HOA" /> : null}
                {need.historic ? <Toggle checked={params.historic} onChange={(v) => set("historic", v)} label="The lot is in a historic district" /> : null}
              </div>
            </div>
          </section>

          <section aria-labelledby={`${ids}-law`} className="border-t border-hairline p-5 sm:p-6 lg:col-span-5 lg:border-t-0">
            <h3 id={`${ids}-law`} className="text-[15px] font-semibold">
              What the law says
            </h3>
            <p className="mt-2 text-[13px] text-ink-2">
              {law.law.code}. {law.law.readFrom}
            </p>
            <dl className="mt-4 grid divide-y divide-hairline border-y border-hairline">
              {law.rules
                .filter((r) => holds(r.when, toInputs(law, params)))
                .slice(0, 8)
                .map((r) => (
                  <div key={r.id + r.rule} className="grid gap-0.5 py-2.5">
                    <dt className="text-[13px] font-semibold text-ink">{r.rule}</dt>
                    <dd className="text-[13px] leading-snug text-ink-2">{r.says}</dd>
                  </div>
                ))}
            </dl>
            <ul className="mt-4 grid gap-1.5 text-[13px]">
              {law.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1.5 text-ink underline decoration-[#CBD5E1] underline-offset-[3px] hover:decoration-ink">
                    {s.label}
                    <ExternalLink className="mt-1 size-3 shrink-0 text-muted" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
            <a href={`/data/states/${law.id}.json`} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
              Open the law file (JSON)
            </a>
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline bg-canvas/60 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <p className="text-[12.5px] text-muted">Results come from the published law. No AI in this check.</p>
          <motion.button
            type="button"
            disabled={running}
            onClick={() => void run(params)}
            {...(running ? {} : PRESS)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-ink px-5 text-[14px] font-semibold text-white transition-colors hover:bg-ink-2 disabled:opacity-70 sm:ml-auto"
          >
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {running ? "Checking" : "Check my plan"}
          </motion.button>
        </div>
      </div>

      <section id="results" aria-label="Results" aria-live="polite" className="mt-10 scroll-mt-24">
        {running ? (
          <div className="flex items-center gap-2 rounded-2xl border border-hairline bg-card px-5 py-6 text-[14px] text-ink-2">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking {law.name} law…
          </div>
        ) : null}
        {phase === "error" ? (
          <div role="alert" className="rounded-xl border border-block/30 bg-white px-5 py-4 text-[14px] text-ink">
            Could not reach the server. Check your connection and try again.
          </div>
        ) : null}
        {phase === "done" && report ? (
          <ResultsReport key={report.generatedAt} report={stateReportView(report)} getShareUrl={() => urlFor(law, runParams ?? params, window.location.href).toString()} />
        ) : null}
        {phase === "idle" ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] px-6 py-10 text-center">
            <p className="text-[15px] font-medium">Your results will appear here.</p>
            <p className="mt-1 text-[13.5px] text-muted">Press Check my plan, or try an example.</p>
          </div>
        ) : null}
      </section>
    </>
  );
}
