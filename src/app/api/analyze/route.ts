import { NextResponse } from "next/server";
import { normalizeInputs, runDeterministicChecks } from "@/lib/deterministicEngine";
import { enrichWithGemini } from "@/lib/gemini";
import { RULES } from "@/lib/rules";
import { LOCAL_OCR_THRESHOLD, type AnalysisResponse, type StructuredInputs } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

interface AnalyzeBody {
  documentText?: unknown;
  documentTitle?: unknown;
  userGoal?: unknown;
  structuredInputs?: Partial<StructuredInputs>;
}

export async function POST(request: Request) {
  let body: AnalyzeBody;
  try {
    body = (await request.json()) as AnalyzeBody;
  } catch {
    return NextResponse.json({ error: "Send a JSON body with structuredInputs." }, { status: 400 });
  }

  const documentText = typeof body.documentText === "string" ? body.documentText : "";
  const documentTitle = typeof body.documentTitle === "string" ? body.documentTitle.slice(0, 200) : "Untitled document";
  const userGoal = typeof body.userGoal === "string" ? body.userGoal : "";
  const inputs = normalizeInputs(body.structuredInputs);

  // 1. Deterministic baseline: always computed, always returned if anything below fails.
  // Selectable characters decide the text-layer (+12) or scanned-PDF (-10) confidence adjustment.
  const charCount = documentText.replace(/\s+/g, "").length;
  const baseline = runDeterministicChecks(body.structuredInputs ?? {}, { charCount });

  const base = {
    dataset: { datasetVersion: RULES.datasetVersion, ordinance: RULES.ordinance, effectiveDate: RULES.effectiveDate },
    inputs,
    documentTitle,
    generatedAt: new Date().toISOString(),
  };

  // 2. Optional Gemini enrichment. Cheap checks first, so no network call is made when it cannot help.
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  let modeReason: string | undefined;
  if (!apiKey) {
    modeReason = "No GEMINI_API_KEY is configured; showing the deterministic rule engine report.";
  } else if (documentText.trim().length < LOCAL_OCR_THRESHOLD) {
    modeReason = `The document has fewer than ${LOCAL_OCR_THRESHOLD} selectable characters, so there is no text for Gemini to read.`;
  } else {
    // Tries each model in geminiModelChain() (default gemini-3.5-flash-lite, then gemini-2.5-flash-lite).
    const enriched = await enrichWithGemini({ apiKey, baseline, documentText, documentTitle, userGoal });
    if (enriched.ok) {
      const payload: AnalysisResponse = { ...enriched.report, analysisMode: "GEMINI_ENRICHED", geminiModel: enriched.model, ...base };
      return NextResponse.json(payload);
    }
    console.error(`[analyze] Falling back to the deterministic engine: ${enriched.reason}`);
    modeReason = `${enriched.reason} Showing the deterministic rule engine report.`;
  }

  const payload: AnalysisResponse = { ...baseline, analysisMode: "DETERMINISTIC_ENGINE", modeReason, ...base };
  return NextResponse.json(payload);
}
