import type { AduType } from "./types";

/** The COV-01 message when the estimated footprint is as large as the lot. */
export const COVERAGE_EXCEEDS_LOT = "House footprint exceeds total lot area";

/**
 * COV-01 ground-footprint estimate, shared by the rule engine and the live site plan so the
 * drawing and the verdict can never disagree. Client-safe: no dataset import.
 *
 * Method (moco-adu-rules.json `lotCoverage.method`): the principal dwelling is assumed to be two
 * stories, so its footprint is half its finished area. An attached or basement ADU sits inside or
 * against that footprint and adds nothing; a detached ADU or converted garage adds its own floor
 * area (one story).
 */
export type CoverageState = "OK" | "NEAR_LIMIT" | "OVER_ZONE_CAP" | "EXCEEDS_LOT";

export interface CoverageInput {
  aduType: AduType;
  aduSqFt: number;
  primarySqFt: number;
  /** The house's real footprint, when it is known. Without it, half the floor area is used. */
  houseFootprintSqFt?: number;
  lotSqFt: number;
  maxCoveragePct: number;
  warningMarginPctPoints: number;
}

export interface CoverageEstimate {
  houseFootprintSqFt: number;
  aduFootprintSqFt: number;
  footprintSqFt: number;
  lotSqFt: number;
  coveragePct: number;
  maxCoveragePct: number;
  state: CoverageState;
}

export function aduAddsFootprint(aduType: AduType): boolean {
  return aduType !== "ATTACHED";
}

export function estimateCoverage(c: CoverageInput): CoverageEstimate {
  const houseFootprintSqFt = c.houseFootprintSqFt && c.houseFootprintSqFt > 0 ? c.houseFootprintSqFt : Math.max(c.primarySqFt, 0) / 2;
  const aduFootprintSqFt = aduAddsFootprint(c.aduType) ? Math.max(c.aduSqFt, 0) : 0;
  const footprintSqFt = houseFootprintSqFt + aduFootprintSqFt;
  // A zero or negative lot cannot hold anything; treat it as fully exceeded rather than divide by 0.
  const lotSqFt = Math.max(c.lotSqFt, 0);
  const coveragePct = lotSqFt > 0 ? (footprintSqFt / lotSqFt) * 100 : Infinity;

  let state: CoverageState;
  if (lotSqFt <= 0 || footprintSqFt >= lotSqFt) state = "EXCEEDS_LOT";
  else if (coveragePct > c.maxCoveragePct) state = "OVER_ZONE_CAP";
  else if (coveragePct > c.maxCoveragePct - c.warningMarginPctPoints) state = "NEAR_LIMIT";
  else state = "OK";

  return { houseFootprintSqFt, aduFootprintSqFt, footprintSqFt, lotSqFt, coveragePct, maxCoveragePct: c.maxCoveragePct, state };
}

/** "112.4%" or "over 999%" for absurd inputs, so labels stay readable. */
export function formatCoveragePct(pct: number): string {
  return Number.isFinite(pct) && pct < 1000 ? `${pct.toFixed(1)}%` : "over 999%";
}
