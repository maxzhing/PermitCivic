import { mocoRuleSource } from "./ruleSources";
import { COVERAGE_EXCEEDS_LOT, estimateCoverage, formatCoveragePct, type CoverageEstimate } from "./coverage";
import { RULES } from "./rules";
import { SCREEN_LIMITS } from "./limits";
import {
  ADU_TYPE_LABELS,
  ADU_TYPE_PHRASES,
  MUNICIPALITY_LABELS,
  ZONES,
  type AduType,
  type AnalysisReport,
  type ChecklistStep,
  type DeterministicFlag,
  type FeeLine,
  type HiddenTrap,
  type Municipality,
  type ProjectBudget,
  type SoftCostSummary,
  type StructuredInputs,
  type Verdict,
  type ZoneId,
} from "./types";

/**
 * Deterministic ADU rule engine for Montgomery County.
 *
 * Every number it reports comes from src/data/rulesets/md-montgomery-county.json (extensions.mocoBenchmark), so a reviewer can
 * audit a verdict line by line against the dataset. The optional Gemini step may
 * rewrite the prose around these results, but never the flags, fees or verdict.
 */

const MUNICIPALITIES: readonly Municipality[] = ["UNINCORPORATED", "ROCKVILLE", "GAITHERSBURG", "TAKOMA_PARK"];
const ADU_TYPES: readonly AduType[] = ["DETACHED", "ATTACHED", "GARAGE_CONVERSION"];
const DEFAULT_PRIMARY_DWELLING_SQFT = 2000;

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const usdRange = (r: { low: number; high: number }) => `${usd(r.low)}–${usd(r.high)}`;
const sqft = (n: number) => `${Math.round(n).toLocaleString("en-US")} sq ft`;

/** Coerce untrusted request JSON into complete, in-range inputs. */
export function normalizeInputs(raw: Partial<StructuredInputs> | null | undefined): Required<StructuredInputs> {
  const src = raw ?? {};
  const zone: ZoneId = ZONES.includes(src.zone as ZoneId) ? (src.zone as ZoneId) : "R-60";
  const num = (v: unknown, fallback: number) => {
    const n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.min(n, 1_000_000) : fallback;
  };
  return {
    municipality: MUNICIPALITIES.includes(src.municipality as Municipality)
      ? (src.municipality as Municipality)
      : "UNINCORPORATED",
    zone,
    aduType: ADU_TYPES.includes(src.aduType as AduType) ? (src.aduType as AduType) : "DETACHED",
    sqft: num(src.sqft, 0),
    primaryDwellingSqFt: num(src.primaryDwellingSqFt, DEFAULT_PRIMARY_DWELLING_SQFT) || DEFAULT_PRIMARY_DWELLING_SQFT,
    lotSizeSqFt: num(src.lotSizeSqFt, RULES.zones[zone].minLotSizeSqFt) || RULES.zones[zone].minLotSizeSqFt,
    nearTransit: Boolean(src.nearTransit),
    sprinklersPlanned: Boolean(src.sprinklersPlanned),
    existingAdusOwned: Math.floor(num(src.existingAdusOwned, 0)),
    affordableCommitment: Boolean(src.affordableCommitment),
    aduHeightFt: Math.min(num(src.aduHeightFt, 0), 200),
    aduLongestWallFt: Math.min(num(src.aduLongestWallFt, 0), 500),
    houseSprinklered: Boolean(src.houseSprinklered),
    garageBuiltBefore2012: Boolean(src.garageBuiltBefore2012),
    // Links made before the stories field existed: over 15 ft tall was read as two stories.
    aduStories: Number(src.aduStories) === 2 ? 2 : Number(src.aduStories) === 1 ? 1 : num(src.aduHeightFt, 0) > 15 ? 2 : 1,
  };
}

/** Ground area the ADU covers: its floor area over its stories. */
export const aduFootprint = (input: Required<StructuredInputs>): number =>
  input.aduType === "DETACHED" ? input.sqft / input.aduStories : input.sqft;

export interface RequiredSetbacks {
  sideFt: number;
  rearFt: number;
  baseSideFt: number;
  baseRearFt: number;
  heightExtraFt: number;
  lengthExtraFt: number;
  /** Height used: the entered height, or 15 ft when none was entered. */
  heightFt: number;
  heightEntered: boolean;
  /** Wall length used: the entered length, or the side of a square footprint when none was entered. */
  wallFt: number;
  wallEntered: boolean;
}

/**
 * Minimum side and rear setbacks for an accessory structure, which an ADU must meet under
 * Ord. 20-36. In R-60 and R-90 they grow with height above 15 ft (2 ft per foot) and with the
 * length of a wall along a side or rear lot line past 24 ft (2 ft per 2 ft). These are minimums:
 * the site plan and design usually decide the real distance.
 */
export function requiredSetbacks(zone: ZoneId, footprintSqFt: number, heightFt: number, wallFt: number): RequiredSetbacks {
  const sb = RULES.zones[zone].detachedAdu;
  const heightEntered = heightFt > 0;
  const wallEntered = wallFt > 0;
  const h = heightEntered ? heightFt : 15;
  const w = wallEntered ? wallFt : Math.sqrt(Math.max(footprintSqFt, 0));
  const hi = sb.heightSetbackIncrease;
  const li = sb.lengthSetbackIncrease;
  const heightExtraFt = hi && h > hi.aboveFt ? Math.ceil((h - hi.aboveFt) * (hi.extraFtPerFtOver ?? 0)) : 0;
  const lengthExtraFt = li && w > li.aboveFt ? Math.ceil((w - li.aboveFt) / 2) * (li.extraFtPer2FtOver ?? 0) : 0;
  return {
    sideFt: sb.sideSetbackFt + heightExtraFt + lengthExtraFt,
    rearFt: sb.rearSetbackFt + heightExtraFt + lengthExtraFt,
    baseSideFt: sb.sideSetbackFt,
    baseRearFt: sb.rearSetbackFt,
    heightExtraFt,
    lengthExtraFt,
    heightFt: h,
    heightEntered,
    wallFt: Math.round(w),
    wallEntered,
  };
}



interface Finding extends DeterministicFlag {
  /** A blocker that can be fixed by design, money or a variance, rather than one that rules the project out. */
  curable?: boolean;
}

export interface Confidence {
  score: number;
  reason: string;
}

const pts = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/**
 * Transparent confidence score, from the weights in confidenceModel of the dataset.
 * It rates how complete and verifiable the inputs are, not the odds of approval:
 * 60 base, then site geometry +9, ADU size +6, zone read from its DPS sheet +7 (or -6 if
 * assumed), setbacks computed from entered height and wall +6, unincorporated +4, estate
 * well & septic -6; clamped to the model's min and max. The document is not scored.
 * Rockville/Gaithersburg (97) and the 2-ADU cap (96) are statutory, so they override.
 */
export function computeConfidence(raw: Partial<StructuredInputs> | null | undefined): Confidence {
  const m = RULES.confidenceModel;
  const src = raw ?? {};
  const adj = (id: string) => {
    const a = m.adjustments.find((x) => x.id === id);
    if (!a) throw new Error(`confidenceModel is missing adjustment ${id}`);
    return a;
  };
  const override = (id: string) => {
    const o = m.overrides.find((x) => x.id === id);
    if (!o) throw new Error(`confidenceModel is missing override ${id}`);
    return o;
  };
  const positive = (v: unknown) => {
    const n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) && n > 0;
  };

  if (src.municipality === "ROCKVILLE" || src.municipality === "GAITHERSBURG") {
    const o = override("MUNICIPAL_CARVE_OUT");
    return { score: o.score, reason: o.reason };
  }
  if (positive(src.existingAdusOwned) && Number(src.existingAdusOwned) >= RULES.ownershipCap.maxAdusPerOwner) {
    const o = override("OWNERSHIP_CAP");
    return { score: o.score, reason: o.reason };
  }

  let score = m.base;
  const parts: string[] = [];
  const apply = (id: string) => {
    const a = adj(id);
    score += a.points;
    parts.push(`${a.reason} (${pts(a.points)})`);
  };

  // The document is not scored: the zoning check never reads it (only the optional AI summary does).
  // Lot and house sizes earn the geometry bonus only when they are physically possible together.
  if (positive(src.lotSizeSqFt) && positive(src.primaryDwellingSqFt)) {
    const footprint = Number(src.primaryDwellingSqFt) / 2 + (src.aduType !== "ATTACHED" && positive(src.sqft) ? Number(src.sqft) : 0);
    if (footprint < Number(src.lotSizeSqFt)) apply("SITE_GEOMETRY");
  }
  if (positive(src.sqft)) apply("ADU_SIZE");
  const zoneKnown = ZONES.includes(src.zone as ZoneId);
  const zoneVerified = zoneKnown && RULES.zones[src.zone as ZoneId].detachedAdu.verified;
  if (zoneVerified) apply("VERIFIED_ZONE");
  const noSetbackCheck = src.aduType === "ATTACHED" || (src.aduType === "GARAGE_CONVERSION" && src.garageBuiltBefore2012 === true);
  if (noSetbackCheck || (positive(src.aduHeightFt) && positive(src.aduLongestWallFt))) apply("SETBACK_INPUTS");
  if (src.municipality === "UNINCORPORATED") apply("UNINCORPORATED");
  if (zoneKnown && !zoneVerified) apply("UNVERIFIED_ZONE");
  if (zoneKnown && RULES.zones[src.zone as ZoneId].estateZone) apply("ESTATE_WELL_SEPTIC");

  const clamped = Math.max(m.min, Math.min(m.max, score));
  const clampNote = clamped !== score ? `; clamped to ${clamped}` : "";
  return { score: clamped, reason: `Base ${m.base}: ${parts.join(", ")}${clampNote}.` };
}

export function runDeterministicChecks(raw: Partial<StructuredInputs>): AnalysisReport {
  const confidence = computeConfidence(raw);
  const input = normalizeInputs(raw);
  const { municipality, zone, aduType, primaryDwellingSqFt, lotSizeSqFt, nearTransit, sprinklersPlanned, existingAdusOwned } = input;
  const carve = RULES.municipalCarveOuts[municipality];
  const takoma = municipality === "TAKOMA_PARK";
  // Bill 41-26 waivers are county fees; they do not apply inside Rockville or Gaithersburg.
  const affordable = input.affordableCommitment && carve.carveOut !== "FULL";
  const zoneRules = RULES.zones[zone];
  const isDetachedLike = aduType === "DETACHED" || aduType === "GARAGE_CONVERSION";

  const flags: Finding[] = [];
  const traps: HiddenTrap[] = [];

  if (input.sqft <= 0) {
    return insufficientInfo(input, confidence);
  }

  // JUR-01: municipal carve-outs ------------------------------------------------
  if (carve.carveOut === "FULL") {
    flags.push({
      ruleId: RULES.municipalCarveOuts.ruleId,
      status: "BLOCKER",
      label: `${carve.label} administers its own zoning and permits. County ADU rules, DPS permits and DHCA licensing do not apply.`,
      citation: carve.citation ?? "Md. Code, Land Use § 20-101",
    });
    traps.push({
      title: "County-drawn plans are rejected at the city counter",
      explanation: `The city uses its own setbacks, size limits and parking rules. County plans and fees do not transfer.`,
      ruleCitation: carve.citation ?? "Md. Code, Land Use § 20-101",
      estimatedCostImpact: "Redrawn plans, plus the $615 DHCA fee if it was already paid",
    });
    return finalize(input, flags, traps, buildMunicipalChecklist(input), confidence);
  }

  if (carve.carveOut === "PARTIAL") {
    flags.push({
      ruleId: RULES.municipalCarveOuts.ruleId,
      status: "WARNING",
      label: `${carve.label}: county zoning, DPS permits and the DHCA application apply. The city also issues its own rental license and tree permits.`,
      citation: carve.citation ?? "",
    });
    traps.push({
      title: "Takoma Park adds a city license on top of DHCA",
      explanation:
        "You pay DHCA $490 instead of $615, then get the city's own rental license. Ask about a tree permit before digging near a large tree.",
      ruleCitation: carve.citation ?? "",
      estimatedCostImpact: "$490 to DHCA, plus the city license fee set by Takoma Park",
    });
  }

  // COV-01 runs for every structure type. A footprint that is as large as the lot itself is not a
  // variance question but impossible geometry (usually a typo in the house or lot area), so it is
  // flagged first and makes the verdict RESTRICTED.
  const coverageCheck = checkCoverage(input);
  if (coverageCheck.estimate.state === "EXCEEDS_LOT") {
    flags.push(coverageCheck.flag);
    if (coverageCheck.trap) traps.push(coverageCheck.trap);
  }

  // FA-01: floor area -----------------------------------------------------------
  const fa = RULES.floorArea;
  const maxAdu = (primaryDwellingSqFt * fa.maxPercentOfPrimaryDwelling) / 100;
  const legacyMax = Math.min(
    (primaryDwellingSqFt * fa.legacyPercentOfPrimaryDwelling) / 100,
    fa.legacyAbsoluteCapSqFt,
  );
  const preexistingGarage = aduType === "GARAGE_CONVERSION" && input.garageBuiltBefore2012;
  if (input.sqft > maxAdu && preexistingGarage) {
    flags.push({
      ruleId: fa.ruleId,
      status: "WARNING",
      label: `${sqft(input.sqft)} is over 75% of a ${sqft(primaryDwellingSqFt)} home (${sqft(maxAdu)}). A detached structure legally built before May 31, 2012 may be exempt if it is not enlarged. Confirm with DPS.`,
      citation: `${fa.citation}; ${RULES.setbacks.garageConversion.preexistingException.citation}`,
    });
  } else if (input.sqft > maxAdu) {
    flags.push({
      ruleId: fa.ruleId,
      status: "BLOCKER",
      label: `${sqft(input.sqft)} exceeds the ${fa.maxPercentOfPrimaryDwelling}% limit of ${sqft(maxAdu)} for a ${sqft(primaryDwellingSqFt)} home.`,
      citation: fa.citation,
      curable: false,
    });
    traps.push({
      title: "Ask how the county measures your house",
      explanation: `The ordinance caps an ADU at ${fa.maxPercentOfPrimaryDwelling}% of the size of the main house but does not say how size is measured. On your numbers, that is ${sqft(maxAdu)}. Tax records and plans may differ.`,
      ruleCitation: fa.citation,
      estimatedCostImpact: "A redesign if it is caught after plans are drawn",
    });
  } else {
    const legacyNote = input.sqft > legacyMax ? ` It would have failed the old ${sqft(legacyMax)} limit.` : "";
    flags.push({
      ruleId: fa.ruleId,
      status: input.sqft > maxAdu * 0.95 ? "WARNING" : "PASS",
      label: `${sqft(input.sqft)} is within the ${fa.maxPercentOfPrimaryDwelling}% limit of ${sqft(maxAdu)}.${legacyNote}`,
      citation: fa.citation,
    });
  }

  // LOT-01: minimum lot size for detached ADUs ----------------------------------
  if (aduType === "DETACHED") {
    const minLot = zoneRules.minLotSizeSqFt;
    const ok = lotSizeSqFt >= minLot;
    flags.push({
      ruleId: "LOT-01",
      status: ok ? "PASS" : "WARNING",
      label: ok
        ? `${sqft(lotSizeSqFt)} lot meets the ${zone} minimum lot area of ${sqft(minLot)}.`
        : `${sqft(lotSizeSqFt)} lot is smaller than the ${zone} minimum of ${sqft(minLot)}. Many older lots are legally undersized; the ADU rules set no separate lot minimum, but confirm the lot is a buildable lot of record with DPS zoning.`,
      citation: zoneRules.citations.lotSize,
    });
  }

  // COV-01: lot coverage (evaluated earlier, pushed here unless the footprint exceeds the lot) --
  if (coverageCheck.estimate.state !== "EXCEEDS_LOT") {
    flags.push(coverageCheck.flag);
    if (coverageCheck.trap) traps.push(coverageCheck.trap);
  }

  // SB-01 / SB-02: setbacks -----------------------------------------------------
  const sb = zoneRules.detachedAdu;
  const req = requiredSetbacks(zone, aduFootprint(input), input.aduHeightFt, input.aduLongestWallFt);
  if (aduType === "DETACHED" || (aduType === "GARAGE_CONVERSION" && !preexistingGarage)) {
    // HT-01: accessory structure height
    if (req.heightEntered) {
      const over = req.heightFt > sb.maxHeightFt;
      flags.push({
        ruleId: "HT-01",
        status: over ? "BLOCKER" : "PASS",
        label: over
          ? `${req.heightFt} ft is taller than the ${sb.maxHeightFt} ft limit for an accessory structure in ${zone}, measured to the highest point of the roof.`
          : `${req.heightFt} ft is within the ${sb.maxHeightFt} ft accessory structure height limit in ${zone}.`,
        citation: zoneRules.citations.setbacks,
        curable: true,
      });
    }
    const parts: string[] = [];
    if (req.heightExtraFt > 0) parts.push(`+${req.heightExtraFt} ft for ${req.heightFt} ft of height`);
    if (req.lengthExtraFt > 0) parts.push(`+${req.lengthExtraFt} ft for a ${req.wallFt} ft wall along the lot line`);
    const grown = parts.length > 0;
    const tight = lotSizeSqFt < zoneRules.minLotSizeSqFt * RULES.setbacks.tightLotRatio;
    const assumed = [
      req.heightEntered ? null : "height not entered (assumed 15 ft or lower)",
      req.wallEntered || !sb.lengthSetbackIncrease ? null : `wall length not entered (assumed ${req.wallFt} ft, a square footprint)`,
    ].filter(Boolean);
    flags.push({
      ruleId: RULES.setbacks.ruleId,
      status: grown || tight || assumed.length ? "WARNING" : "PASS",
      label:
        `Minimum setbacks: ${req.sideFt} ft side, ${req.rearFt} ft rear` +
        (grown ? ` (${req.baseSideFt} ft / ${req.baseRearFt} ft base, ${parts.join(", ")})` : "") +
        `, rear yard only.` +
        (assumed.length ? ` Based on ${assumed.join(" and ")}.` : "") +
        (sb.heightSetbackIncrease ? ` Each foot above ${sb.heightSetbackIncrease.aboveFt} ft adds ${sb.heightSetbackIncrease.extraFtPerFtOver} ft to both.` : "") +
        " Corner lots need more. These are minimums; the site plan decides the real distance.",
      citation: zoneRules.citations.setbacks,
    });
    // FP-01: the accessory building footprint cap does not bind a detached ADU.
    const fp = sb.footprintCap;
    flags.push({
      ruleId: "FP-01",
      status: "PASS",
      label: `The footprint cap for sheds and garages (${fp.pctOfMainFootprint}% of the house footprint or ${sqft(fp.orSqFt)}) does not apply to a detached ADU.`,
      citation: "MoCo Zoning Code § 59.3.7.4.A.2 and the § 59.4.4 zone tables (exception for § 3.3.3.C)",
    });
    if (grown) {
      traps.push({
        title: "Taller and longer buildings sit farther from the lot line",
        explanation: `The ${sb.sideSetbackFt} ft side and ${sb.rearSetbackFt} ft rear setbacks in ${zone} grow 2 ft for each foot of height over 15 ft, and more for a wall over 24 ft. This check adds the wall increase to both setbacks.`,
        ruleCitation: zoneRules.citations.setbacks,
        estimatedCostImpact: "A smaller or shorter building, or a redesign if found after drawings",
      });
    }
  }
  if (aduType === "GARAGE_CONVERSION") {
    const gc = RULES.setbacks.garageConversion;
    const ex = gc.preexistingException;
    flags.push({
      ruleId: gc.ruleId,
      status: "WARNING",
      label: preexistingGarage
        ? `A garage legally built before May 31, 2012 can keep its setbacks if it is not enlarged or raised and gets no new windows on the wall nearest a neighbor. Bring proof of the build date.`
        : `A garage built after May 31, 2012 (or of unknown date) must meet today's ${req.sideFt} ft side and ${req.rearFt} ft rear minimums. Older garages often sit about ${gc.typicalLegacySetbackFt} ft from the line; measure on your plat.`,
      citation: ex.citation,
      curable: true,
    });
    traps.push({
      title: preexistingGarage ? "The pre-2012 exception is lost if you enlarge the garage" : "Check when the garage was built before paying for plans",
      explanation: preexistingGarage
        ? `${ex.conditions} Raising the roof for a loft, pushing out a wall or adding a window toward the neighbor puts the building back under today's setbacks.`
        : `${gc.issue} County permit records or SDAT can date the garage.`,
      ruleCitation: ex.citation,
      estimatedCostImpact: preexistingGarage
        ? "A redesign, or a Board of Appeals variance if the change is essential"
        : `If it does not qualify: a smaller footprint, or a Board of Appeals variance (${varianceCost()})`,
    });
  }

  // FIRE-01: NFPA 13D sprinklers --------------------------------------------------
  const fire = RULES.fireSuppression;
  if (fire.requiredFor.includes(aduType) || (aduType === "ATTACHED" && input.houseSprinklered)) {
    flags.push({
      ruleId: fire.ruleId,
      status: sprinklersPlanned ? "PASS" : "BLOCKER",
      label: sprinklersPlanned
        ? `${fire.standard} included, as required for a ${ADU_TYPE_PHRASES[aduType]}.`
        : aduType === "ATTACHED"
          ? `The house is sprinklered, so the attached ADU needs an ${fire.standard} too; none is planned.`
          : `A ${ADU_TYPE_LABELS[aduType].toLowerCase()} requires an ${fire.standard}; none is planned.`,
      citation: fire.citation,
      curable: true,
    });
    traps.push({
      title: sprinklersPlanned ? "The sprinkler can force a water meter upsize" : "No sprinklers, no building permit",
      explanation: sprinklersPlanned
        ? `${fire.relatedWsscImpact} The meter change is a separate WSSC permit that DPS will ask for.`
        : `DPS Fire Protection reviews ${fire.standard} shop drawings before the building permit is released. ${fire.relatedWsscImpact}`,
      ruleCitation: fire.citation,
      estimatedCostImpact: sprinklersPlanned
        ? "WSSC sets the charge for a larger meter or service line"
        : `About ${usdRange(fire.estimatedCostUsd)} for the system (planning estimate), plus any meter or service line WSSC requires`,
    });
  } else {
    flags.push({
      ruleId: fire.ruleId,
      status: "PASS",
      label: `No sprinkler requirement: an attached or basement ADU needs one only if the house is already sprinklered.`,
      citation: fire.citation,
    });
  }

  // LIC-01: strict licensing order -----------------------------------------------
  const lic = RULES.licensing;
  {
    flags.push({
      ruleId: lic.ruleId,
      status: "WARNING",
      label: `Order matters: DHCA Class 3 application (${usd(takoma ? lic.dhcaClass3.takomaParkFeeUsd : lic.dhcaClass3.feeUsd)}), ${lic.yardSignNotice.days}-day yard sign, DHCA preliminary inspection, then the DPS building permit with DHCA's report and stamped floor plan.`,
      citation: lic.dhcaClass3.citation,
    });
    traps.push({
      title: "Start with DHCA, not DPS, and do not start work early",
      explanation: `${lic.summary} ${lic.yardSignNotice.requirement}`,
      ruleCitation: lic.yardSignNotice.citation,
      estimatedCostImpact: "Weeks of delay if DPS is filed first; work started before DHCA's report can block the license",
    });
  }

  // OWN-01 / OWN-02 / FEE-01: Bill 41-26 (enacted over veto Dec 1, 2026) -------------
  // County zoning applies in Takoma Park, so the ownership rules do too; only DPS fees can be waived there.
  const own = RULES.ownerOccupancy;
  const cap = RULES.ownershipCap;
  const bill = RULES.legislativeHistory.bill41_26;
  flags.push({
    ruleId: own.ruleId,
    status: own.required ? "WARNING" : "PASS",
    label: own.required
      ? `An owner must live in the house or the ADU. Bill 41-26 (veto overridden ${bill.overrideVote} on Dec 1, 2026) removes this once it takes effect, expected about ${fmtDate(bill.expectedEffectiveDate)}; confirm with DHCA.`
      : "Owner occupancy is not required.",
    citation: own.citation,
  });
  const adusAfter = existingAdusOwned + 1;
  flags.push({
    ruleId: cap.ruleId,
    status: adusAfter > cap.maxAdusPerOwner ? "BLOCKER" : "PASS",
    label:
      adusAfter > cap.maxAdusPerOwner
        ? `This would be ADU number ${adusAfter} for this owner; once Bill 41-26 takes effect, owners are capped at ${cap.maxAdusPerOwner}.`
        : `ADU ${adusAfter} of the ${cap.maxAdusPerOwner} per owner that Bill 41-26 allows once in effect.`,
    citation: cap.citation,
    curable: cap.curable,
  });
  if (adusAfter > cap.maxAdusPerOwner) {
    traps.push({
      title: "The per-owner cap counts every ADU you hold",
      explanation: `Once Bill 41-26 takes effect, each owner is limited to ${cap.maxAdusPerOwner} ADUs.`,
      ruleCitation: cap.citation,
      estimatedCostImpact: "Design and application costs for the extra unit",
    });
  }
  const waiver = RULES.affordabilityFeeWaiver;
  if (affordable) {
    const waived = dpsBuildingFee(input).totalUsd + (takoma ? lic.dhcaClass3.takomaParkFeeUsd : lic.dhcaClass3.feeUsd);
    flags.push({
      ruleId: waiver.ruleId,
      status: "WARNING",
      label: takoma
        ? `Affordable ADU (≤${waiver.maxAmiPct}% AMI for ${waiver.termYears} years): DHCA and DPS fees waived once Bill 41-26 takes effect. The City of Takoma Park license fee is not covered.`
        : `Affordable ADU (≤${waiver.maxAmiPct}% AMI for ${waiver.termYears} years): DHCA license and DPS permit fees waived once Bill 41-26 takes effect.`,
      citation: waiver.citation,
    });
    traps.push({
      title: "The fee waiver is a 10-year rent commitment",
      explanation: `${waiver.commitment} WSSC charges are not waived. Not available until Bill 41-26 takes effect.`,
      ruleCitation: waiver.citation,
      estimatedCostImpact: `Saves about ${usd(Math.round(waived))} in fees; weigh against ${waiver.termYears} years of below-market rent`,
    });
  }

  // PARK-01 / PARK-02: parking ---------------------------------------------------
  const park = RULES.parking;
  if (nearTransit) {
    flags.push({
      ruleId: park.ruleId,
      status: "PASS",
      label: `Within ${park.transitExemption.radiusMiles} mile of a Metrorail, Purple Line or MARC Rail station: ${park.transitExemption.result.toLowerCase()}.`,
      citation: park.transitExemption.citation,
    });
  } else {
    flags.push({
      ruleId: park.ruleId,
      status: "WARNING",
      label:
        aduType === "GARAGE_CONVERSION"
          ? `Converting the garage removes parking, and the lot is more than ${park.transitExemption.radiusMiles} mile from a Metrorail, Purple Line or MARC station. The site plan must show ${park.requiredSpacesOutsideTransitArea} space for the ADU plus any the house is required to keep, or you need a Hearing Examiner waiver.`
          : `More than ${park.transitExemption.radiusMiles} mile from a Metrorail, Purple Line or MARC station: ${park.requiredSpacesOutsideTransitArea} on-site space for the ADU, on top of any the house must have. If the house has no on-site parking, only the ADU space is needed. A Hearing Examiner can waive it.`,
      citation: park.transitExemption.citation,
      curable: true,
    });
    if (aduType === "GARAGE_CONVERSION") {
      traps.push({
        title: "The garage you convert may be your required parking",
        explanation: `${park.garageConversionReplacement.issue} A new pad may also need a right-of-way permit if the curb cut changes. ${park.waiver}`,
        ruleCitation: park.transitExemption.citation,
        estimatedCostImpact: `${usdRange(park.garageConversionReplacement.estimatedCostUsd)} for a new parking pad (planning estimate)`,
      });
    }
  }

  // WELL-SEPTIC-01: estate zones on private well & septic ------------------------------
  const ws = RULES.wellSeptic;
  const estate = zoneRules.estateZone;
  if (ws.appliesToZones.includes(zone)) {
    flags.push({ ruleId: ws.ruleId, status: "WARNING", label: isDetachedLike ? ws.label : ws.labelAttached, citation: ws.citation });
    traps.push({
      title: isDetachedLike ? "On septic, a detached ADU needs its own system" : "The septic system may cap the added unit",
      explanation: isDetachedLike
        ? `A detached ADU needs a new septic system and reserve area. The first soil test usually runs only February 1 to April 15. ${ws.costNote}`
        : `A second unit adds wastewater, so DPS Well & Septic checks whether the existing system can take it. ${ws.costNote}`,
      ruleCitation: ws.citation,
      estimatedCostImpact: `${usdRange(ws.estimatedCostUsd)} for testing and design; ${usdRange(ws.expansionCostUsd)} for a new system (planning estimates)`,
    });
  }

  // UTIL-01: WSSC ---------------------------------------------------------------------
  if (isDetachedLike) {
    flags.push({
      ruleId: RULES.utilities.ruleId,
      status: "WARNING",
      label: estate
        ? "If the lot is on public water or sewer, WSSC must confirm the service can carry a second unit."
        : "WSSC must confirm the existing water and sewer service can carry a second unit.",
      citation: RULES.utilities.citation,
    });
    if (aduType === "DETACHED") {
      traps.push({
        title: "Budget for water and sewer connections",
        explanation: `${RULES.utilities.detachedServiceReview}`,
        ruleCitation: RULES.utilities.citation,
        estimatedCostImpact: `${usdRange(RULES.utilities.estimatedCostUsd)} for charges and connection (planning estimate; WSSC sets the charges)`,
      });
    }
  }

  // DRAIN-01: drainage plan ------------------------------------------------------------
  if (aduType === "DETACHED") {
    flags.push({ ruleId: "DRAIN-01", status: "WARNING", label: `${RULES.drainage.detachedAdu}`, citation: RULES.drainage.citation });
  } else if (aduType === "ATTACHED") {
    flags.push({
      ruleId: "DRAIN-01",
      status: "WARNING",
      label: `Work inside the existing walls needs no drainage plan. If you are adding on: ${lowerFirst(RULES.drainage.addition)} ${RULES.infillCoverage.note}`,
      citation: `${RULES.drainage.citation}; ${RULES.infillCoverage.citation}`,
    });
  }

  const use = RULES.useStandards;
  flags.push({
    ruleId: "USE-01",
    status: "WARNING",
    label: `${use.oneAduPerLot} ${use.noShortTermRental} ${use.occupancy}${aduType === "ATTACHED" ? ` ${use.entrance} ${use.basementCeiling}` : ""}`,
    citation: use.citation,
  });

  return finalize(input, flags, traps, buildCountyChecklist(input), confidence);
}

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** "$440 filing fee + $220 sign deposit, half refunded; hearing at least 35 days after filing". */
function varianceCost(): string {
  const v = RULES.setbacks.garageConversion.variance;
  return `${usd(v.filingFeeUsd)} filing fee plus a ${usd(v.signFeeUsd)} sign deposit, half refunded; the hearing is at least 35 days after filing`;
}

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** The DPS building permit and filing fee from the published residential schedule. */
export function dpsBuildingFee(input: Required<StructuredInputs>): { permitUsd: number; filingUsd: number; totalUsd: number; kind: string } {
  const f = RULES.licensing.dpsBuildingPermit.feeSchedule;
  const area = Math.max(input.sqft, 0);
  if (input.aduType === "DETACHED") {
    const permit = Math.min(area, 5000) * f.newPerSqFt + Math.max(area - 5000, 0) * f.newOver5000PerSqFt;
    const filing = Math.max((permit * f.filingPctOfPermit) / 100, f.newFilingMinUsd);
    return { permitUsd: permit, filingUsd: filing, totalUsd: permit + filing, kind: "new building" };
  }
  const permit = area * f.alterationPerSqFt;
  const filing = Math.max((permit * f.filingPctOfPermit) / 100, f.addAlterFilingMinUsd);
  return { permitUsd: permit, filingUsd: filing, totalUsd: permit + filing, kind: "alteration of existing space" };
}

/** Whole-project budget: design, site, construction, sprinklers, fees and utilities. */
export function buildProjectBudget(input: Required<StructuredInputs>, feesUsd: number | null): ProjectBudget | null {
  const carve = RULES.municipalCarveOuts[input.municipality];
  if (input.sqft <= 0) return null;
  const pb = RULES.projectBudget;
  const lines: ProjectBudget["lines"] = [];
  for (const l of pb.lines) {
    if (!l.appliesTo.includes(input.aduType)) continue;
    if (l.perSqFt) {
      const [lo = 0, hi = 0] = l.perSqFt;
      lines.push({ label: `${l.label} (${sqft(input.sqft)} at $${lo}–$${hi}/sq ft)`, lowUsd: lo * input.sqft, highUsd: hi * input.sqft, basis: l.basis });
    } else if (l.low !== undefined && l.high !== undefined) {
      lines.push({ label: l.label, lowUsd: l.low, highUsd: l.high, basis: l.basis });
    }
  }
  const fire = RULES.fireSuppression;
  if (carve.carveOut !== "FULL" && (fire.requiredFor.includes(input.aduType) || (input.aduType === "ATTACHED" && input.houseSprinklered))) {
    lines.push({ label: "NFPA 13D sprinkler system", lowUsd: fire.estimatedCostUsd.low, highUsd: fire.estimatedCostUsd.high, basis: "PermitClear planning estimate" });
  }
  if (RULES.zones[input.zone].estateZone) {
    lines.push({ label: "Septic testing and design", lowUsd: RULES.wellSeptic.estimatedCostUsd.low, highUsd: RULES.wellSeptic.estimatedCostUsd.high, basis: "PermitClear planning estimate" });
  }
  if (feesUsd !== null) {
    lines.push({ label: "County license and building permit fees (other permits extra)", lowUsd: feesUsd, highUsd: feesUsd, basis: "DHCA fee and DPS FY2027 fee schedule" });
  }
  let maxIdx = 0;
  lines.forEach((l, i) => {
    if (l.highUsd > (lines[maxIdx]?.highUsd ?? 0)) maxIdx = i;
  });
  if (lines[maxIdx]) lines[maxIdx] = { ...lines[maxIdx]!, largest: true };
  return {
    lines,
    totalLowUsd: lines.reduce((s, l) => s + l.lowUsd, 0),
    totalHighUsd: lines.reduce((s, l) => s + l.highUsd, 0),
    note:
      carve.carveOut === "FULL"
        ? `${pb.note} ${carve.label} sets its own fees, so they are not included.`
        : pb.note,
    sources: pb.sources,
  };
}

// ---------------------------------------------------------------------------------

function insufficientInfo(input: Required<StructuredInputs>, confidence: Confidence): AnalysisReport {
  return {
    verdict: "INSUFFICIENT INFO",
    confidenceScore: confidence.score,
    confidenceReason: confidence.reason,
    plainEnglishSummary:
      "Enter the proposed ADU floor area to run the diagnostic. Every size, coverage and parking check depends on it.",
    estimatedTimeline: "Not estimated until the ADU size is known.",
    deterministicFlags: [
      {
        ruleId: RULES.floorArea.ruleId,
        status: "WARNING",
        label: "Proposed ADU floor area is missing.",
        citation: RULES.floorArea.citation,
      },
    ],
    hiddenTraps: [],
    actionChecklist: input.municipality === "UNINCORPORATED" ? buildCountyChecklist(input) : buildMunicipalChecklist(input),
    questionsToAskInspector: [
      "How do you measure the size of my house for the 75% limit, and does my basement count?",
    ],
    softCostSummary: buildSoftCosts(input),
    projectBudget: null,
    limits: [...SCREEN_LIMITS],
  };
}

/** COV-01 for any structure type, via the same estimate the site plan draws. */
export function checkCoverage(input: Required<StructuredInputs>): { estimate: CoverageEstimate; flag: Finding; trap: HiddenTrap | null } {
  const zoneRules = RULES.zones[input.zone];
  const estimate = estimateCoverage({
    aduType: input.aduType,
    aduSqFt: aduFootprint(input),
    primarySqFt: input.primaryDwellingSqFt,
    lotSqFt: input.lotSizeSqFt,
    maxCoveragePct: zoneRules.maxLotCoveragePct,
    warningMarginPctPoints: RULES.lotCoverage.warningMarginPctPoints,
  });
  const { footprintSqFt, houseFootprintSqFt, aduFootprintSqFt, coveragePct, state } = estimate;
  const limit = zoneRules.maxLotCoveragePct;
  const citation = zoneRules.citations.coverage;
  const ruleId = RULES.lotCoverage.ruleId;
  const pct = formatCoveragePct(coveragePct);
  const parts = aduFootprintSqFt > 0
    ? `${sqft(houseFootprintSqFt)} house + ${sqft(aduFootprintSqFt)} ADU`
    : `${sqft(houseFootprintSqFt)} house; the ${input.aduType === "ATTACHED" ? "attached or basement ADU" : "ADU"} adds no ground footprint`;
  const assumption = aduFootprintSqFt > 0 ? `assumes a two-story home and a ${input.aduType === "DETACHED" && input.aduStories === 2 ? "two" : "one"}-story ADU` : "assumes a two-story home";

  if (state === "EXCEEDS_LOT") {
    return {
      estimate,
      flag: {
        ruleId,
        status: "BLOCKER",
        label: `${COVERAGE_EXCEEDS_LOT}: estimated ground footprint of ${sqft(footprintSqFt)} (${parts}) on a ${sqft(input.lotSizeSqFt)} lot, ${pct} coverage against the ${input.zone} limit of ${limit}%.`,
        citation,
        curable: false,
      },
      trap: {
        title: "Check the house and lot areas before anything else",
        explanation: `One number is probably off. Is the lot in acres (1 acre is 43,560 sq ft)? Check both against your tax record.`,
        ruleCitation: citation,
        estimatedCostImpact: "No permit can issue on these figures",
      },
    };
  }

  const over = state === "OVER_ZONE_CAP";
  const existing = aduFootprintSqFt === 0;
  return {
    estimate,
    flag: {
      ruleId,
      status: over ? "BLOCKER" : state === "NEAR_LIMIT" ? "WARNING" : "PASS",
      label: over
        ? `Estimated lot coverage ${pct} exceeds the ${input.zone} limit of ${limit}% (${parts}; ${assumption}).`
        : `Estimated lot coverage ${pct} against the ${input.zone} limit of ${limit}% (${parts}; ${assumption}).`,
      citation,
      curable: true,
    },
    trap: over
      ? {
          title: existing ? "The existing house is already over the coverage limit" : "Over the coverage cap means a variance or a smaller footprint",
          explanation: existing
            ? `At ${pct} against ${limit}%, the house footprint alone is over the ${input.zone} cap. If it was built legally it may be nonconforming, which lets an interior or basement ADU proceed, but DPS will ask for a surveyed coverage table; any addition needs a Board of Appeals variance.`
            : `At ${pct} against ${limit}%, the plan needs a smaller footprint or a Board of Appeals variance, and a variance has to rest on something unusual about the lot itself.${input.aduStories === 1 && input.aduType === "DETACHED" ? " A two-story ADU halves the added footprint for the same floor area." : ""}`,
          ruleCitation: citation,
          estimatedCostImpact: existing
            ? "A boundary and coverage survey"
            : `A redesign, or a variance (${varianceCost()})`,
        }
      : state === "NEAR_LIMIT"
        ? {
            title: "Sheds and covered porches count toward coverage",
            explanation: `You are within ${Math.max(0, limit - coveragePct).toFixed(1)} percentage points of the ${limit}% cap. A survey may come in higher.`,
            ruleCitation: citation,
            estimatedCostImpact: "A coverage survey before design",
          }
        : null,
  };
}

function finalize(
  input: Required<StructuredInputs>,
  findings: Finding[],
  traps: HiddenTrap[],
  checklist: ChecklistStep[],
  confidence: Confidence,
): AnalysisReport {
  const blockers = findings.filter((f) => f.status === "BLOCKER");
  const warnings = findings.filter((f) => f.status === "WARNING");
  const hardBlocker = blockers.some((f) => !f.curable);

  let verdict: Verdict;
  if (hardBlocker) verdict = "RESTRICTED";
  else if (blockers.length > 0) verdict = "CONDITIONAL / NEEDS VARIANCE";
  else verdict = "LIKELY ALLOWED";
  const soft = buildSoftCosts(input);

  return {
    verdict,
    confidenceScore: confidence.score,
    confidenceReason: confidence.reason,
    plainEnglishSummary: summarize(input, verdict, blockers, warnings),
    estimatedTimeline: blockers.some((b) => b.ruleId === RULES.lotCoverage.ruleId && !b.curable)
      ? "Not estimated: no permit can issue on the house and lot areas as entered."
      : estimateTimeline(input, blockers.length > 0),
    deterministicFlags: findings.map((f): DeterministicFlag => ({ ruleId: f.ruleId, status: f.status, label: f.label, citation: f.citation, sourceUrl: mocoRuleSource(f.ruleId, input.zone) })),
    hiddenTraps: traps,
    actionChecklist: checklist,
    questionsToAskInspector: inspectorQuestions(input, findings),
    softCostSummary: soft,
    projectBudget: buildProjectBudget(input, soft.filingFees.totalUsd),
    limits: [...SCREEN_LIMITS],
  };
}

/**
 * The upfront money picture shown under the verdict: what the county and WSSC charge to file,
 * what the code makes you buy, and the design rework this check helps avoid. Uses the same
 * waiver and jurisdiction logic as LIC-01 / FEE-01 / JUR-01.
 */
export function buildSoftCosts(input: Required<StructuredInputs>): SoftCostSummary {
  const carve = RULES.municipalCarveOuts[input.municipality];
  const full = carve.carveOut === "FULL";
  const takoma = input.municipality === "TAKOMA_PARK";
  const affordable = input.affordableCommitment && !full;
  const waiver = `Bill 41-26 affordable ADU (≤${RULES.affordabilityFeeWaiver.maxAmiPct}% AMI, ${RULES.affordabilityFeeWaiver.termYears} yrs)`;

  // Filing fees ---------------------------------------------------------------
  const sched = RULES.licensing.dpsBuildingPermit.feeSchedule;
  const dps = dpsBuildingFee(input);
  let lines: FeeLine[];
  let note: string;
  if (full) {
    lines = [{ agency: "Municipality", label: `${carve.label} permit and rental license fees`, usd: null, approximate: false, waived: false }];
    note = `${carve.label} sets its own permit and license fees; county DHCA and DPS fees do not apply, and the county affordable-ADU waiver cannot reduce them.`;
  } else {
    lines = [];
    lines.push(
      takoma
        ? { agency: "DHCA", label: "DHCA Class 3 ADU application ($260 filing, $230 sign; the city issues the license)", usd: RULES.licensing.dhcaClass3.takomaParkFeeUsd, approximate: false, waived: affordable }
        : { agency: "DHCA", label: "DHCA Class 3 ADU license ($260 filing, $230 sign, $125 first year)", usd: RULES.licensing.dhcaClass3.feeUsd, approximate: false, waived: affordable },
    );
    lines.push({ agency: "DPS", label: `DPS building permit and filing fee (${dps.kind})`, usd: Math.round(dps.totalUsd), approximate: true, waived: affordable });
    lines.push({
      agency: "DPS",
      label: "Electrical, mechanical, fire protection, drainage and right-of-way permits",
      usd: null,
      approximate: false,
      waived: false,
      unknownText: "Other DPS permits (separate fees)",
    });
    lines.push({ agency: "WSSC", label: "WSSC plumbing and gas permits", usd: null, approximate: false, waived: false, unknownText: "WSSC permits (WSSC fee)" });
    if (takoma) {
      lines.push({ agency: "Municipality", label: "City of Takoma Park rental license", usd: null, approximate: false, waived: false });
    }
    note = affordable
      ? `${waiver}, once Bill 41-26 takes effect: DHCA and DPS fees are waived; WSSC charges${takoma ? " and the city license" : ""} are not.`
      : `DPS fee computed from the ${sched.label}. ${sched.note}`;
  }
  const payable = lines.filter((l) => !l.waived && l.usd !== null);
  const totalUsd = full ? null : payable.reduce((sum, l) => sum + (l.usd ?? 0), 0);

  // Code-mandated hardware ------------------------------------------------------
  const fire = RULES.fireSuppression;
  const sprinklered = fire.requiredFor.includes(input.aduType) || (input.aduType === "ATTACHED" && input.houseSprinklered);
  const nfpa = fire.standard.split(" ").slice(0, 2).join(" "); // "NFPA 13D"
  const hardware = full
    ? { lowUsd: null, highUsd: null, label: "Set by city building code", note: `${carve.label} applies its own building code; ask the city whether sprinklers are required.` }
    : sprinklered
      ? {
          lowUsd: fire.estimatedCostUsd.low,
          highUsd: fire.estimatedCostUsd.high,
          label: `${nfpa} residential sprinklers`,
          note: `${input.aduType === "ATTACHED" ? "Required because the house is sprinklered" : `Required for ${input.aduType === "DETACHED" ? "detached ADUs" : "garage conversions"}`} (${fire.ruleId}). ${fire.relatedWsscImpact}`,
        }
      : { lowUsd: 0, highUsd: 0, label: "No sprinkler mandate", note: `${fire.attachedRule} (${fire.ruleId})` };

  return {
    filingFees: { lines, totalUsd, approximate: lines.some((l) => l.approximate && !l.waived), note },
    hardware,
    // The whole-project budget replaces the old "design rework avoided" estimate.
    savings: null,
  };
}

function summarize(
  input: Required<StructuredInputs>,
  verdict: Verdict,
  blockers: Finding[],
  warnings: Finding[],
): string {
  const where = input.municipality === "UNINCORPORATED" ? "Montgomery County" : MUNICIPALITY_LABELS[input.municipality];
  const what = `${sqft(input.sqft)} ${ADU_TYPE_PHRASES[input.aduType]}`;
  const carve = RULES.municipalCarveOuts[input.municipality];

  if (carve.carveOut === "FULL") {
    return `${carve.label} runs its own zoning, permits and rental licensing, so county rules do not apply to a ${what} there. Start with the city's planning staff and do not pay county fees.`;
  }
  const impossible = blockers.find((b) => b.ruleId === RULES.lotCoverage.ruleId && !b.curable);
  if (impossible) {
    return `${COVERAGE_EXCEEDS_LOT}. The ${sqft(input.primaryDwellingSqFt)} house${input.aduType === "ATTACHED" ? "" : ` plus the ${sqft(input.sqft)} ADU`} would need at least ${sqft(
      input.primaryDwellingSqFt / 2 + (input.aduType === "ATTACHED" ? 0 : aduFootprint(input)),
    )} of ground on a ${sqft(input.lotSizeSqFt)} lot, so no permit can issue as entered. Check the house and lot areas against the tax record and plat, then check again.`;
  }
  const blockerText = blockers.length
    ? ` ${blockers.length} item${blockers.length > 1 ? "s" : ""} must be fixed before a permit can issue.`
    : "";
  const lead =
    verdict === "LIKELY ALLOWED"
      ? `A ${what} in ${input.zone} (${where}) meets the county's zoning standards on the numbers you entered. A survey and a design confirm it.`
      : verdict === "RESTRICTED"
        ? `A ${what} in ${input.zone} (${where}) does not fit the county rules as proposed.`
        : `A ${what} in ${input.zone} (${where}) can work if the items below are fixed.`;
  const order =
    carve.carveOut === "PARTIAL"
      ? `including the filing order (DHCA first, then DPS) and the city's own rental license`
      : "including the filing order: DHCA application, yard sign and preliminary inspection come before the DPS building permit";
  return `${lead}${blockerText} ${warnings.length} item${warnings.length === 1 ? "" : "s"} to check or plan for, ${order}.`;
}

function estimateTimeline(input: Required<StructuredInputs>, hasBlockers: boolean): string {
  const carve = RULES.municipalCarveOuts[input.municipality];
  if (carve.carveOut === "FULL") return `Set by ${carve.label}; county timelines do not apply.`;
  const t = RULES.timeline;
  const [dLo = 6, dHi = 12] = t.designWeeks;
  const [hLo = 6, hHi = 8] = t.dhcaWeeks;
  const [revLo = 6, revHi = 10] = RULES.licensing.dpsBuildingPermit.reviewWeeks;
  const [cLo = 3, cHi = 6] = t.constructionMonths[input.aduType];
  const [lLo = 5, lHi = 8] = t.licenseWeeks;
  // Design and the DHCA application can overlap; DPS review follows DHCA's preliminary report.
  const permitLo = Math.max(dLo, hLo) + revLo;
  const permitHi = dHi + hHi + revHi;
  const septic = RULES.zones[input.zone].estateZone ? " Septic water-table tests run only February 1 to April 15, which can add months." : "";
  const variance =
    input.aduType === "GARAGE_CONVERSION" && !input.garageBuiltBefore2012
      ? ` A setback variance would add about ${RULES.setbacks.garageConversion.variance.typicalTimelineWeeks.join("–")} weeks.`
      : "";
  const blockers = hasBlockers ? " Fixing the blockers above adds time." : "";
  return `About ${permitLo}–${permitHi} weeks to a building permit (design ${dLo}–${dHi} wks, DHCA application and preliminary inspection ${hLo}–${hHi} wks, DPS review ${revLo}–${revHi} wks), then ${cLo}–${cHi} months of construction and ${lLo}–${lHi} weeks for DHCA's final inspection and license. Planning estimates.${septic}${variance}${blockers}`;
}

function inspectorQuestions(input: Required<StructuredInputs>, findings: Finding[]): string[] {
  const has = (id: string, status?: string) => findings.some((f) => f.ruleId === id && (!status || f.status === status));
  const q: string[] = [];

  if (RULES.municipalCarveOuts[input.municipality].carveOut === "FULL") {
    const city = RULES.municipalCarveOuts[input.municipality].label;
    return [
      `Does ${city} allow a ${ADU_TYPE_PHRASES[input.aduType]} on my lot, and which section of the city code sets its size limit and setbacks?`,
      `Does ${city} require owner occupancy or cap the number of ADUs per owner? The county's Bill 41-26 changes do not apply inside city limits.`,
      `Is a sprinkler system required for this ADU type under the city's adopted fire code, and who reviews the drawings?`,
    ];
  }
  if (input.aduType === "GARAGE_CONVERSION") {
    q.push(
      input.garageBuiltBefore2012
        ? "What proof of the garage's construction date do you accept for the pre-2012 exception, and does replacing the roof or garage door count as enlarging it?"
        : "My garage is closer to the lot line than today's setback. If I cannot show it was built before May 31, 2012, is a Board of Appeals variance the only route?",
    );
  }
  if (has("SB-01", "WARNING") && (input.aduType === "DETACHED" || input.aduType === "GARAGE_CONVERSION")) {
    q.push("How do you measure the height and the wall length that increase accessory structure setbacks, and do roof overhangs or eaves count toward the setback?");
  }
  if (has("WELL-SEPTIC-01")) {
    q.push(input.aduType === "ATTACHED"
        ? "Can my existing septic system and reserve area take an ADU inside the house?"
        : "Is there room on my lot for the separate septic system and reserve area a detached ADU needs, and when can the soil tests be done?");
  }
  if (has("OWN-01", "WARNING")) {
    q.push("When does Bill 41-26 take effect, and if I apply before then, does the owner-occupancy requirement stay on my license?");
  }
  if (has("FIRE-01")) {
    q.push("Does my water service line and meter need to be upsized for the sprinkler system, and which WSSC permit covers it?");
  }
  if (has("PARK-01", "WARNING") || has("PARK-01", "BLOCKER")) {
    q.push("Can the ADU's parking space be tandem in my existing driveway, or must it be independently accessible?");
  }
  if (has("FA-01")) {
    q.push(`For the 75% size limit, how is my house's ${sqft(input.primaryDwellingSqFt)} measured, and is my basement counted?`);
  }
  return q.slice(0, 4);
}

function buildCountyChecklist(input: Required<StructuredInputs>): ChecklistStep[] {
  const lic = RULES.licensing;
  const takoma = input.municipality === "TAKOMA_PARK";
  const affordable = input.affordableCommitment;
  const detachedLike = input.aduType !== "ATTACHED";
  const dps = dpsBuildingFee(input);
  const dhcaFee = takoma ? lic.dhcaClass3.takomaParkFeeUsd : lic.dhcaClass3.feeUsd;
  const steps: Omit<ChecklistStep, "stepNumber">[] = [];

  steps.push({
    action: detachedLike
      ? "Get a boundary survey, then have an architect and engineers draw the ADU"
      : "Have an architect or designer draw the ADU; bring in a structural engineer if walls or openings change",
    agency: "Owner",
    requiredFormOrDoc: detachedLike
      ? `Survey with lot lines, easements and existing structures; site plan with setbacks; architectural and structural drawings${input.aduType === "DETACHED" ? "; drainage plan" : ""}`
      : "Floor plans with ceiling heights, egress windows, entrance and gross floor areas",
    estimatedFee: "See the project budget",
    proTip: "Check setbacks, height and coverage before detailed drawings.",
  });
  steps.push({
    action: "Apply to DHCA for the Class 3 Accessory Dwelling Unit license",
    agency: "DHCA",
    requiredFormOrDoc: "Application; proof of residency and signed affidavit for every owner; ADU floor plan and parking/driveway sketch on 8.5×11 sheets",
    estimatedFee: affordable ? `${usd(dhcaFee)} (waived once Bill 41-26 takes effect)` : usd(dhcaFee),
    proTip: `If you have an HOA, confirm it allows ADUs first.`,
  });
  steps.push({
    action: `Post the DHCA notice sign in the yard for at least ${lic.yardSignNotice.days} days`,
    agency: "DHCA",
    requiredFormOrDoc: "The DHCA sign, posted within 5 days of acceptance",
    estimatedFee: "Included in the DHCA fee",
    proTip: "Keep it up until DHCA inspects, then return it within 30 days.",
  });
  steps.push({
    action: "DHCA preliminary inspection; receive the Preliminary Inspection Report and stamped floor plan",
    agency: "DHCA",
    requiredFormOrDoc: "Access to the house and the ADU space",
    estimatedFee: "$0",
    proTip: "Do not start construction before this report.",
  });
  if (RULES.zones[input.zone].estateZone) {
    steps.push({
      action: "Septic: water-table and percolation tests, then an engineer's septic plan and permit",
      agency: "DPS",
      requiredFormOrDoc: "Soils test results; septic plan for a separate system and reserve area",
      estimatedFee: usdRange(RULES.wellSeptic.estimatedCostUsd),
      proTip: "Water-table tests usually run February 1 to April 15. Book early.",
    });
  }
  if (takoma) {
    steps.push({
      action: "Ask the City of Takoma Park whether you need a tree permit",
      agency: "Municipality",
      requiredFormOrDoc: "Site plan showing the ADU, utility trenches and nearby trees",
      estimatedFee: "Set by the city",
      proTip: "Do this before any digging.",
    });
  }
  steps.push({
    action: "Apply to DPS for the building permit and the other permits the work needs",
    agency: "DPS",
    requiredFormOrDoc: `DHCA Preliminary Inspection Report and stamped floor plan; plans per DPS submittal guidelines${detachedLike ? `; site plan${input.aduType === "DETACHED" ? "; drainage plan" : ""}; sprinkler drawings` : ""}`,
    estimatedFee: affordable ? `About ${usd(Math.round(dps.totalUsd))} building permit (waived once Bill 41-26 takes effect); other permits extra` : `About ${usd(Math.round(dps.totalUsd))} building permit; electrical, mechanical, fire protection and others extra`,
    proTip: "Disturbing 5,000 sq ft or more also needs a sediment control permit.",
  });
  steps.push({
    action: "Get WSSC plumbing and gas permits; confirm the water line and meter size",
    agency: "WSSC",
    requiredFormOrDoc: "WSSC plumbing permit application; fixture count; sprinkler demand if sprinklered",
    estimatedFee: "Set by WSSC",
    proTip: "Ask early whether sprinklers need a bigger meter.",
  });
  steps.push({
    action: "Build, pass DPS inspections and the final inspection",
    agency: "DPS",
    requiredFormOrDoc: `Approved plans on site${input.aduType === "DETACHED" ? "; Use and Occupancy certificate for the detached ADU" : ""}`,
    estimatedFee: input.aduType === "DETACHED" ? "Use and Occupancy fee (separate)" : "Included in permits",
    proTip: "Inspections depend on the project type.",
  });
  steps.push({
    action: takoma ? "DHCA final inspection, then the City of Takoma Park rental license" : "DHCA final inspection; license approved 30 days after the Director's final report",
    agency: takoma ? "Municipality" : "DHCA",
    requiredFormOrDoc: "All permits finalized; lead paint certificate and MDE registration if the house was built before 1978",
    estimatedFee: takoma ? "City license fee, set by the city" : "$0",
    proTip: "Do not advertise or rent the unit before the license is issued.",
  });

  return steps.map((s, i) => ({ ...s, stepNumber: i + 1 }));
}

function buildMunicipalChecklist(input: Required<StructuredInputs>): ChecklistStep[] {
  const carve = RULES.municipalCarveOuts[input.municipality];
  const rockville = input.municipality === "ROCKVILLE";
  const steps: Omit<ChecklistStep, "stepNumber">[] = [
    {
      action: `Request a zoning verification from ${carve.zoningAuthority}`,
      agency: "Municipality",
      requiredFormOrDoc: "Zoning verification request with lot plat and proposed ADU location",
      estimatedFee: "Set by City fee schedule",
      proTip: "Ask which ADU size limit applies; city limits are not tied to the county's 75% rule.",
    },
    {
      action: `Apply for the building permit with ${carve.permitAuthority}`,
      agency: "Municipality",
      requiredFormOrDoc: "City building permit application, site plan, architectural plans",
      estimatedFee: "Set by City fee schedule",
      proTip: "Do not file with county DPS. It will be rejected as outside county jurisdiction.",
    },
    {
      action: rockville ? "Find out who supplies your water, then confirm the service can carry a second unit" : "Confirm water and sewer service capacity with WSSC",
      agency: rockville ? "Municipality" : "WSSC",
      requiredFormOrDoc: rockville ? "Your address, for the city's water service provider map" : "WSSC plumbing permit application",
      estimatedFee: "Set by the utility",
      proTip: rockville ? "The City of Rockville runs its own water and sewer system for most of the city; WSSC serves the rest." : "Ask before design whether the line and meter can also carry sprinklers.",
    },
    {
      action: `Obtain the ${carve.rentalLicensing} before renting`,
      agency: "Municipality",
      requiredFormOrDoc: "City rental license application and inspection",
      estimatedFee: "Set by City fee schedule",
      proTip: "DHCA's $615 Class 3 license does not apply inside city limits.",
    },
  ];
  return steps.map((s, i) => ({ ...s, stepNumber: i + 1 }));
}
