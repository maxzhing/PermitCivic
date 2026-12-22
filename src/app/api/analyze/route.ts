import { NextResponse } from "next/server";
import { buildGenericAudit, buildMocoAudit, buildStateAudit } from "@/lib/auditServer";
import { normalizeInputs, runDeterministicChecks } from "@/lib/deterministicEngine";
import { runGenericEngine, type GenericInputs } from "@/lib/engine/generic";
import { runStateCheck } from "@/lib/engine/stateLaw";
import { STATE_LAWS } from "@/lib/stateLaws";
import type { StateInputs } from "@/types/stateLaw";
import { BENCHMARK_JURISDICTION, isJurisdictionId, rulesetFor } from "@/lib/rulesets";
import { enrichWithGemini } from "@/lib/gemini";
import { RULES } from "@/lib/rules";
import { LOCAL_OCR_THRESHOLD, type AnalysisResponse, type GenericAnalysisResponse, type StateAnalysisResponse, type StructuredInputs } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

interface AnalyzeBody {
  documentText?: unknown;
  documentTitle?: unknown;
  userGoal?: unknown;
  structuredInputs?: Partial<StructuredInputs>;
  /** Ruleset to run; omitted means Montgomery County (the benchmark engine). */
  jurisdictionId?: unknown;
  /** Inputs for the generic engine (every jurisdiction except Montgomery County). */
  genericInputs?: Partial<GenericInputs>;
  /** Two-letter code of a statewide check, with its inputs. */
  stateId?: unknown;
  stateInputs?: Partial<StateInputs>;
}

export async function POST(request: Request) {
  let body: AnalyzeBody;
  try {
    body = (await request.json()) as AnalyzeBody;
  } catch {
    return NextResponse.json({ error: "Send a JSON body with structuredInputs." }, { status: 400 });
  }

  if (body === null || typeof body !== "object") {
    return NextResponse.json({ error: "Send a JSON body with structuredInputs." }, { status: 400 });
  }

  // Statewide checks: what a state ADU law protects.
  if (body.stateId !== undefined) {
    const law = typeof body.stateId === "string" && Object.hasOwn(STATE_LAWS, body.stateId) ? STATE_LAWS[body.stateId] : undefined;
    if (!law) return NextResponse.json({ error: "Unknown stateId." }, { status: 400 });
    const report = runStateCheck(law, body.stateInputs ?? {});
    const payload: StateAnalysisResponse = { ...report, analysisMode: "STATE_LAW", audit: buildStateAudit(report) };
    return NextResponse.json(payload);
  }

  // Jurisdictions other than Montgomery County run on the generic engine over their unified
  // ruleset. It is deterministic and has no document or Gemini step.
  const jurisdictionId = typeof body.jurisdictionId === "string" && isJurisdictionId(body.jurisdictionId) ? body.jurisdictionId : "md-montgomery-county";
  if (typeof body.jurisdictionId === "string" && !isJurisdictionId(body.jurisdictionId)) {
    return NextResponse.json({ error: `Unknown jurisdictionId "${body.jurisdictionId}".` }, { status: 400 });
  }
  if (jurisdictionId !== "md-montgomery-county") {
    const report = runGenericEngine({ ...(body.genericInputs ?? {}), jurisdictionId });
    const payload: GenericAnalysisResponse = { ...report, analysisMode: "GENERIC_ENGINE", audit: buildGenericAudit(report) };
    return NextResponse.json(payload);
  }

  const documentText = typeof body.documentText === "string" ? body.documentText : "";
  const documentTitle = typeof body.documentTitle === "string" ? body.documentTitle.slice(0, 200) : "Untitled document";
  const userGoal = typeof body.userGoal === "string" ? body.userGoal : "";
  const inputs = normalizeInputs(body.structuredInputs);

  // 1. Deterministic baseline: always computed, always returned if anything below fails.
  // Selectable characters decide the text-layer (+12) or scanned-PDF (-10) confidence adjustment.
  const baseline = runDeterministicChecks(body.structuredInputs ?? {});

  const base = {
    dataset: { datasetVersion: RULES.datasetVersion, ordinance: RULES.ordinance, effectiveDate: RULES.effectiveDate },
    inputs,
    documentTitle,
    generatedAt: new Date().toISOString(),
    unverified: rulesetFor(BENCHMARK_JURISDICTION).verification.unverified,
    disclaimer: rulesetFor(BENCHMARK_JURISDICTION).disclaimer,
  };

  // 2. Optional Gemini enrichment. Cheap checks first, so no network call is made when it cannot help.
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  let modeReason: string | undefined;
  if (!apiKey) {
    modeReason = "The AI summary is turned off. The rule check above is complete without it.";
  } else if (documentText.trim().length < LOCAL_OCR_THRESHOLD) {
    modeReason = "The document has no readable text, so there was nothing for the AI summary to read. The rule check above is complete without it.";
  } else {
    // Tries each model in geminiModelChain() (default gemini-3.5-flash-lite, then gemini-2.5-flash-lite).
    const enriched = await enrichWithGemini({ apiKey, baseline, documentText, documentTitle, userGoal });
    if (enriched.ok) {
      const draft = { ...enriched.report, analysisMode: "GEMINI_ENRICHED" as const, geminiModel: enriched.model, ...base };
      const payload: AnalysisResponse = { ...draft, audit: buildMocoAudit(draft) };
      return NextResponse.json(payload);
    }
    console.error(`[analyze] Falling back to the deterministic engine: ${enriched.reason}`);
    modeReason = enriched.overclaim
      ? "The AI summary was left out because it claimed more than a screen can tell you. The rule check above is complete without it."
      : "The AI summary was unavailable this time. The rule check above is complete without it.";
  }

  const draft = { ...baseline, analysisMode: "DETERMINISTIC_ENGINE" as const, modeReason, ...base };
  const payload: AnalysisResponse = { ...draft, audit: buildMocoAudit(draft) };
  return NextResponse.json(payload);
}
