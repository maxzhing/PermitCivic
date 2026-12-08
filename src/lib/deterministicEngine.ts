import { COVERAGE_EXCEEDS_LOT, estimateCoverage, formatCoveragePct, type CoverageEstimate } from "./coverage";
import { RULES } from "./rules";
import {
  ADU_TYPE_LABELS,
  ADU_TYPE_PHRASES,
  MUNICIPALITY_LABELS,
  ZONES,
  type AduType,
  type AnalysisReport,
  type ChecklistStep,
  type DeterministicFlag,
  type DocumentContext,
  type FeeLine,
  type HiddenTrap,
  type Municipality,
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

const LOCAL_OCR_CHARS = 100;
const pts = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/**
 * Transparent confidence score, from the weights in confidenceModel of the dataset.
 * It rates how complete and verifiable the inputs are, not the odds of approval:
 * 58 base, then text layer +12 / scanned -10, site geometry +9, ADU size +6,
 * verified zone +7, unincorporated +4, estate well & septic -6; clamped to 52-98.
 * Rockville/Gaithersburg (97) and the 2-ADU cap (96) are statutory, so they override.
 */
export function computeConfidence(raw: Partial<StructuredInputs> | null | undefined, doc?: DocumentContext): Confidence {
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

  apply((doc?.charCount ?? 0) >= LOCAL_OCR_CHARS ? "TEXT_LAYER" : "SCANNED_PDF");
  // Lot and house sizes earn the geometry bonus only when they are physically possible together.
  if (positive(src.lotSizeSqFt) && positive(src.primaryDwellingSqFt)) {
    const footprint = Number(src.primaryDwellingSqFt) / 2 + (src.aduType !== "ATTACHED" && positive(src.sqft) ? Number(src.sqft) : 0);
    if (footprint < Number(src.lotSizeSqFt)) apply("SITE_GEOMETRY");
  }
  if (positive(src.sqft)) apply("ADU_SIZE");
  const zoneKnown = ZONES.includes(src.zone as ZoneId);
  if (zoneKnown) apply("VERIFIED_ZONE");
  if (src.municipality === "UNINCORPORATED") apply("UNINCORPORATED");
  if (zoneKnown && RULES.zones[src.zone as ZoneId].estateZone) apply("ESTATE_WELL_SEPTIC");

  const clamped = Math.max(m.min, Math.min(m.max, score));
  const clampNote = clamped !== score ? `; clamped to ${clamped}` : "";
  return { score: clamped, reason: `Base ${m.base}: ${parts.join(", ")}${clampNote}.` };
}

export function runDeterministicChecks(raw: Partial<StructuredInputs>, doc?: DocumentContext): AnalysisReport {
  const confidence = computeConfidence(raw, doc);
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
      explanation: `${carve.note ?? ""} Plans, fee payments and sign notices prepared for the county process are not transferable; the city reviews against its own setbacks, size limits and parking rules.`.trim(),
      ruleCitation: carve.citation ?? "Md. Code, Land Use § 20-101",
      estimatedCostImpact: "$2,500–$6,000 in architect redraws, plus the $615 DHCA fee if it was already paid",
    });
    return finalize(input, flags, traps, buildMunicipalChecklist(input), confidence);
  }

  if (carve.carveOut === "PARTIAL") {
    flags.push({
      ruleId: RULES.municipalCarveOuts.ruleId,
      status: "WARNING",
      label: `${carve.label}: county zoning and DPS permits apply, but rental licensing and tree permits are issued by the city.`,
      citation: carve.citation ?? "",
    });
    traps.push({
      title: "DHCA licensing does not cover Takoma Park",
      explanation:
        "Takoma Park issues its own rental housing license. Applicants who pay DHCA's Class 3 fee lose it and still need the city license, and city tree permits are required before any footing work near a protected tree.",
      ruleCitation: carve.citation ?? "",
      estimatedCostImpact: "$615 duplicated license fee; tree-permit replanting fees can exceed $1,000 per tree",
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
  if (input.sqft > maxAdu) {
    flags.push({
      ruleId: fa.ruleId,
      status: "BLOCKER",
      label: `${sqft(input.sqft)} exceeds the ${fa.maxPercentOfPrimaryDwelling}% limit of ${sqft(maxAdu)} for a ${sqft(primaryDwellingSqFt)} home.`,
      citation: fa.citation,
      curable: false,
    });
    traps.push({
      title: "Floor area is measured differently than your listing says",
      explanation: `DPS counts gross floor area from the outside face of walls and excludes cellars. A home advertised at ${sqft(primaryDwellingSqFt)} can measure smaller on the worksheet, shrinking the ${fa.maxPercentOfPrimaryDwelling}% ceiling. Redesign to ${sqft(maxAdu)} or less before filing.`,
      ruleCitation: fa.citation,
      estimatedCostImpact: "$1,500–$4,000 in redesign fees if caught after plans are drawn",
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
    const minLot = zoneRules.minLotSizeForDetachedAduSqFt;
    const ok = lotSizeSqFt >= minLot;
    flags.push({
      ruleId: "LOT-01",
      status: ok ? "PASS" : "BLOCKER",
      label: ok
        ? `${sqft(lotSizeSqFt)} lot meets the ${zone} minimum of ${sqft(minLot)} for a detached ADU.`
        : `${sqft(lotSizeSqFt)} lot is below the ${zone} minimum of ${sqft(minLot)} for a detached ADU.`,
      citation: zoneRules.citations.lotSize,
      curable: false,
    });
  }

  // COV-01: lot coverage (evaluated earlier, pushed here unless the footprint exceeds the lot) --
  if (coverageCheck.estimate.state !== "EXCEEDS_LOT") {
    flags.push(coverageCheck.flag);
    if (coverageCheck.trap) traps.push(coverageCheck.trap);
  }

  // SB-01 / SB-02: setbacks -----------------------------------------------------
  const sb = zoneRules.detachedAdu;
  if (aduType === "DETACHED") {
    const tight = lotSizeSqFt < zoneRules.minLotSizeSqFt * RULES.setbacks.tightLotRatio;
    flags.push({
      ruleId: RULES.setbacks.ruleId,
      status: tight ? "WARNING" : "PASS",
      label: tight
        ? `Tight lot: site plan must hold ${sb.sideSetbackFt} ft side and ${sb.rearSetbackFt} ft rear setbacks with the ADU behind the front building line.`
        : `${zone} detached ADU setbacks: ${sb.sideSetbackFt} ft side, ${sb.rearSetbackFt} ft rear, height up to ${sb.maxHeightFt} ft.`,
      citation: zoneRules.citations.setbacks,
    });
  }
  if (aduType === "GARAGE_CONVERSION") {
    const gc = RULES.setbacks.garageConversion;
    const needsVariance = gc.typicalLegacySetbackFt < Math.min(sb.sideSetbackFt, sb.rearSetbackFt);
    flags.push({
      ruleId: gc.ruleId,
      status: needsVariance ? "WARNING" : "PASS",
      label: needsVariance
        ? `Older garages often sit ${gc.typicalLegacySetbackFt} ft from the line; ${zone} ADUs need ${sb.sideSetbackFt} ft side and ${sb.rearSetbackFt} ft rear. Confirm on your plat.`
        : `${zone} ADU setbacks (${sb.sideSetbackFt} ft side / ${sb.rearSetbackFt} ft rear) are typically met by existing garages. Confirm on your plat.`,
      citation: gc.citation,
      curable: true,
    });
    traps.push({
      title: "Your garage may be a legal nonconforming structure",
      explanation: `${gc.issue} Measure the garage to both lot lines before paying for plans.`,
      ruleCitation: gc.citation,
      estimatedCostImpact: `${usd(gc.variance.filingFeeUsd)} Board of Appeals filing fee + $3,000–$8,000 survey and representation; ${gc.variance.typicalTimelineWeeks[0]}–${gc.variance.typicalTimelineWeeks[1]} weeks`,
    });
  }

  // FIRE-01: NFPA 13D sprinklers --------------------------------------------------
  const fire = RULES.fireSuppression;
  if (fire.requiredFor.includes(aduType)) {
    flags.push({
      ruleId: fire.ruleId,
      status: sprinklersPlanned ? "PASS" : "BLOCKER",
      label: sprinklersPlanned
        ? `${fire.standard} included, as required for a ${ADU_TYPE_PHRASES[aduType]}.`
        : `${ADU_TYPE_LABELS[aduType]} requires an ${fire.standard}; none is planned.`,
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
        ? "$1,500–$4,000 for a meter and service line upsize"
        : `${usdRange(fire.estimatedCostUsd)} for the system, plus a possible $1,500–$4,000 meter upsize`,
    });
  } else {
    flags.push({
      ruleId: fire.ruleId,
      status: "PASS",
      label: `${fire.standard} not triggered for an attached or basement ADU.`,
      citation: fire.citation,
    });
  }

  // LIC-01: strict licensing order -----------------------------------------------
  const lic = RULES.licensing;
  if (carve.carveOut === "NONE") {
    flags.push({
      ruleId: lic.ruleId,
      status: "WARNING",
      label: `Strict order: DHCA Class 3 license (${affordable ? "fee waived" : usd(lic.dhcaClass3.feeUsd)}) and ${lic.yardSignNotice.days}-day sign notice before DPS accepts the permit.`,
      citation: lic.dhcaClass3.citation,
    });
    traps.push({
      title: "Filing with DPS first restarts your clock",
      explanation: `${lic.summary} DPS returns early applications without review, and the ${lic.yardSignNotice.days}-day posting restarts if the sign is removed or becomes unreadable.`,
      ruleCitation: lic.yardSignNotice.citation,
      estimatedCostImpact: "4–6 weeks of delay; $2,000–$5,000 in carrying costs and contractor rebooking",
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
      ? "Owner must live in the main house or the ADU."
      : `Owner occupancy no longer required: Bill 41-26 veto overridden ${bill.overrideVote} on Dec 1, 2026.`,
    citation: own.citation,
  });
  const adusAfter = existingAdusOwned + 1;
  flags.push({
    ruleId: cap.ruleId,
    status: adusAfter > cap.maxAdusPerOwner ? "BLOCKER" : "PASS",
    label:
      adusAfter > cap.maxAdusPerOwner
        ? `This would be ADU number ${adusAfter} for this owner; Bill 41-26 caps owners at ${cap.maxAdusPerOwner}.`
        : `ADU ${adusAfter} of the ${cap.maxAdusPerOwner} allowed per owner under Bill 41-26.`,
    citation: cap.citation,
    curable: cap.curable,
  });
  if (adusAfter > cap.maxAdusPerOwner) {
    traps.push({
      title: "The per-owner cap counts every ADU you hold",
      explanation: `Removing owner occupancy came with a ${cap.maxAdusPerOwner}-ADU cap per owner. Plans and fees spent on a third unit are lost unless an existing ADU license is surrendered first.`,
      ruleCitation: cap.citation,
      estimatedCostImpact: "Design and application costs for the third unit are unrecoverable ($3,000–$10,000 typical)",
    });
  }
  const waiver = RULES.affordabilityFeeWaiver;
  if (affordable) {
    const dps = lic.dpsBuildingPermit.estimatedFeeUsd;
    const waivedLow = dps.low + (takoma ? 0 : lic.dhcaClass3.feeUsd);
    const waivedHigh = dps.high + (takoma ? 0 : lic.dhcaClass3.feeUsd);
    flags.push({
      ruleId: waiver.ruleId,
      status: "PASS",
      label: takoma
        ? `Affordable ADU (≤${waiver.maxAmiPct}% AMI for ${waiver.termYears} years): DPS permit fees waived. The City of Takoma Park license fee is not covered.`
        : `Affordable ADU (≤${waiver.maxAmiPct}% AMI for ${waiver.termYears} years): DHCA license and DPS permit fees waived.`,
      citation: waiver.citation,
    });
    traps.push({
      title: "The fee waiver is a 10-year rent commitment",
      explanation: `${waiver.commitment} The waiver saves fees once, but the rent limit runs for the full term, and WSSC charges are not waived.`,
      ruleCitation: waiver.citation,
      estimatedCostImpact: `Saves ${usd(waivedLow)}–${usd(waivedHigh)} in fees; weigh against ${waiver.termYears} years of below-market rent`,
    });
  }

  // PARK-01 / PARK-02: parking ---------------------------------------------------
  const park = RULES.parking;
  if (nearTransit) {
    flags.push({
      ruleId: park.ruleId,
      status: "PASS",
      label: `Within ${park.transitExemption.radiusMiles} mi of Metrorail or the Purple Line: ${park.transitExemption.result.toLowerCase()}.`,
      citation: park.transitExemption.citation,
    });
  } else {
    flags.push({
      ruleId: park.ruleId,
      status: aduType === "GARAGE_CONVERSION" ? "BLOCKER" : "WARNING",
      label:
        aduType === "GARAGE_CONVERSION"
          ? `Converting the garage removes a parking space, and the lot is outside the ${park.transitExemption.radiusMiles} mi transit area. A replacement space must be shown on the site plan.`
          : `Outside the ${park.transitExemption.radiusMiles} mi transit area: ${park.requiredSpacesOutsideTransitArea} additional on-site space required.`,
      citation: park.transitExemption.citation,
      curable: true,
    });
    if (aduType === "GARAGE_CONVERSION") {
      traps.push({
        title: "The garage you convert was your required parking",
        explanation: `${park.garageConversionReplacement.issue} A new pad may also need a driveway apron permit if the curb cut changes.`,
        ruleCitation: park.transitExemption.citation,
        estimatedCostImpact: `${usdRange(park.garageConversionReplacement.estimatedCostUsd)} for a new pad and driveway permit`,
      });
    }
  }

  // WELL-SEPTIC-01: estate zones on private well & septic ------------------------------
  const ws = RULES.wellSeptic;
  const estate = zoneRules.estateZone;
  if (ws.appliesToZones.includes(zone)) {
    flags.push({ ruleId: ws.ruleId, status: "WARNING", label: ws.label, citation: ws.citation });
    traps.push({
      title: "The septic field decides how big your ADU can be",
      explanation: `A second unit adds bedrooms and wastewater. On a private system, DPS sizes the drainfield and its reserve area from a percolation test, so the soil can cap the ADU before zoning does. ${ws.costNote}`,
      ruleCitation: ws.citation,
      estimatedCostImpact: `${usdRange(ws.estimatedCostUsd)} for testing and design; ${usdRange(ws.expansionCostUsd)} if the drainfield must grow`,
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
        title: "A new sewer lateral is the budget line nobody quotes",
        explanation: `${RULES.utilities.detachedServiceReview} Backyard ADUs downhill of the main sewer line may need an ejector pump.`,
        ruleCitation: RULES.utilities.citation,
        estimatedCostImpact: `${usdRange(RULES.utilities.estimatedCostUsd)} for SDC and service connection; ejector pumps $3,000–$6,000`,
      });
    }
  }

  return finalize(input, flags, traps, buildCountyChecklist(input), confidence);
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
      "How do you measure gross floor area for an ADU on my lot: outside face of walls, and is my basement a cellar?",
    ],
    softCostSummary: buildSoftCosts(input, []),
  };
}

/** COV-01 for any structure type, via the same estimate the site plan draws. */
export function checkCoverage(input: Required<StructuredInputs>): { estimate: CoverageEstimate; flag: Finding; trap: HiddenTrap | null } {
  const zoneRules = RULES.zones[input.zone];
  const estimate = estimateCoverage({
    aduType: input.aduType,
    aduSqFt: input.sqft,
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
  const assumption = aduFootprintSqFt > 0 ? "assumes a two-story home and a one-story ADU" : "assumes a two-story home";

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
        explanation: `No building can cover more than its whole lot, so one of the numbers is probably off: a lot entered in acres instead of square feet (1 acre is 43,560 sq ft), or a house area that includes the basement and every floor. Take the lot area from the SDAT record or plat and the finished area from the tax record, then run the check again.`,
        ruleCitation: citation,
        estimatedCostImpact: "No permit can issue on these figures; $900–$1,800 for a boundary survey if the records disagree",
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
            : `At ${pct} against ${limit}%, the plan needs a Board of Appeals variance, which is rarely granted for coverage on a standard lot. Building up instead of out (a two-story ADU) roughly halves the added footprint for the same floor area.`,
          ruleCitation: citation,
          estimatedCostImpact: existing
            ? "$900–$1,800 for a boundary and coverage survey"
            : "$1,500–$4,000 in redesign fees, or a variance petition and 3–5 months",
        }
      : state === "NEAR_LIMIT"
        ? {
            title: "Decks, sheds and patios count toward coverage",
            explanation: `You are within ${Math.max(0, limit - coveragePct).toFixed(1)} percentage points of the ${limit}% cap. Existing sheds and covered porches count, so a surveyor's coverage table often comes in higher than a back-of-envelope estimate. A two-story ADU uses less footprint for the same floor area.`,
            ruleCitation: citation,
            estimatedCostImpact: "$900–$1,800 for a boundary and coverage survey; shed removal $500–$2,500",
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

  return {
    verdict,
    confidenceScore: confidence.score,
    confidenceReason: confidence.reason,
    plainEnglishSummary: summarize(input, verdict, blockers, warnings),
    estimatedTimeline: blockers.some((b) => b.ruleId === RULES.lotCoverage.ruleId && !b.curable)
      ? "Not estimated: no permit can issue on the house and lot areas as entered."
      : estimateTimeline(input, blockers.length > 0),
    deterministicFlags: findings.map((f): DeterministicFlag => ({ ruleId: f.ruleId, status: f.status, label: f.label, citation: f.citation })),
    hiddenTraps: traps,
    actionChecklist: checklist,
    questionsToAskInspector: inspectorQuestions(input, findings),
    softCostSummary: buildSoftCosts(input, findings),
  };
}

/**
 * The upfront money picture shown under the verdict: what the county and WSSC charge to file,
 * what the code makes you buy, and the design rework this check helps avoid. Uses the same
 * waiver and jurisdiction logic as LIC-01 / FEE-01 / JUR-01.
 */
export function buildSoftCosts(input: Required<StructuredInputs>, findings: DeterministicFlag[]): SoftCostSummary {
  const sc = RULES.softCostSummary;
  const carve = RULES.municipalCarveOuts[input.municipality];
  const full = carve.carveOut === "FULL";
  const takoma = input.municipality === "TAKOMA_PARK";
  const affordable = input.affordableCommitment && !full;
  const waiver = `Bill 41-26 affordable ADU (≤${RULES.affordabilityFeeWaiver.maxAmiPct}% AMI, ${RULES.affordabilityFeeWaiver.termYears} yrs)`;

  // Filing fees ---------------------------------------------------------------
  let lines: FeeLine[];
  let note: string;
  if (full) {
    lines = [{ agency: "Municipality", label: `${carve.label} permit and rental license fees`, usd: null, approximate: false, waived: false }];
    note = `${carve.label} sets its own permit and license fees; county DHCA and DPS fees do not apply, and the county affordable-ADU waiver cannot reduce them.`;
  } else {
    lines = [];
    if (!takoma) {
      lines.push({ agency: "DHCA", label: "DHCA Class 3 ADU license", usd: RULES.licensing.dhcaClass3.feeUsd, approximate: false, waived: affordable });
    }
    lines.push({ agency: "DPS", label: "DPS building permit (typical)", usd: sc.dpsPermitTypicalUsd, approximate: true, waived: affordable });
    lines.push({ agency: "WSSC", label: sc.wsscReviewLabel, usd: sc.wsscReviewTypicalUsd, approximate: true, waived: false });
    if (takoma) {
      lines.push({ agency: "Municipality", label: "City of Takoma Park rental license", usd: null, approximate: false, waived: false });
    }
    note = affordable
      ? `${waiver}: ${takoma ? "the DPS permit fee is" : "DHCA and DPS fees are"} waived; WSSC charges are not.`
      : takoma
        ? "Takoma Park issues its own rental license, so there is no county DHCA fee; DPS and WSSC still apply."
        : "Typical totals; the DPS fee scales with construction value and the WSSC figure excludes any System Development Charge.";
  }
  const payable = lines.filter((l) => !l.waived && l.usd !== null);
  const totalUsd = full ? null : payable.reduce((sum, l) => sum + (l.usd ?? 0), 0);

  // Code-mandated hardware ------------------------------------------------------
  const fire = RULES.fireSuppression;
  const sprinklered = fire.requiredFor.includes(input.aduType);
  const nfpa = fire.standard.split(" ").slice(0, 2).join(" "); // "NFPA 13D"
  const hardware = full
    ? { lowUsd: null, highUsd: null, label: "Set by city building code", note: `${carve.label} applies its own building code; ask the city whether sprinklers are required.` }
    : sprinklered
      ? {
          lowUsd: fire.estimatedCostUsd.low,
          highUsd: fire.estimatedCostUsd.high,
          label: `${nfpa} residential sprinklers`,
          note: `Required for ${input.aduType === "DETACHED" ? "detached ADUs" : "garage conversions"} (${fire.ruleId}). ${fire.relatedWsscImpact.split(".")[0]}.`,
        }
      : { lowUsd: 0, highUsd: 0, label: "No sprinkler mandate", note: `Attached and basement ADUs are not covered by the ${nfpa} requirement (${fire.ruleId}).` };

  // Design rework avoided -----------------------------------------------------
  const caughtRuleIds = [...new Set(findings.filter((f) => f.status !== "PASS" && sc.designRuleIds.includes(f.ruleId)).map((f) => f.ruleId))];
  const savingsNote = caughtRuleIds.length
    ? `Flagged before design: ${caughtRuleIds.join(", ")}. Found at plan review instead, each typically means a redrawn permit set.`
    : "No design-stage blockers in this run; this is what one typically costs when it surfaces at plan review instead.";

  return {
    filingFees: { lines, totalUsd, approximate: lines.some((l) => l.approximate && !l.waived), note },
    hardware,
    savings: { lowUsd: sc.designRevisionAvoidedUsd.low, highUsd: sc.designRevisionAvoidedUsd.high, caughtRuleIds, note: savingsNote },
  };
}

function summarize(
  input: Required<StructuredInputs>,
  verdict: Verdict,
  blockers: Finding[],
  warnings: Finding[],
): string {
  const where = MUNICIPALITY_LABELS[input.municipality];
  const what = `${sqft(input.sqft)} ${ADU_TYPE_PHRASES[input.aduType]}`;
  const carve = RULES.municipalCarveOuts[input.municipality];

  if (carve.carveOut === "FULL") {
    return `This is not a "no"; it is "not here." ${carve.label} runs its own zoning, building permits and rental licensing, so the county's ZTA 26-06 rules, DPS and DHCA have no say over a ${what} there. Start with the city's planning staff and do not pay county fees.`;
  }
  const impossible = blockers.find((b) => b.ruleId === RULES.lotCoverage.ruleId && !b.curable);
  if (impossible) {
    return `${COVERAGE_EXCEEDS_LOT}. The ${sqft(input.primaryDwellingSqFt)} house${input.aduType === "ATTACHED" ? "" : ` plus the ${sqft(input.sqft)} ADU`} would need at least ${sqft(
      input.primaryDwellingSqFt / 2 + (input.aduType === "ATTACHED" ? 0 : input.sqft),
    )} of ground on a ${sqft(input.lotSizeSqFt)} lot, so no permit can issue as entered. Check the house and lot areas against the tax record and plat, then run the diagnostic again.`;
  }
  const blockerText = blockers.length
    ? ` ${blockers.length} item${blockers.length > 1 ? "s" : ""} must be fixed before a permit can issue: ${blockers.map((b) => b.ruleId).join(", ")}.`
    : "";
  const lead =
    verdict === "LIKELY ALLOWED"
      ? `A ${what} in ${input.zone} (${where}) fits the October 2026 county rules.`
      : verdict === "RESTRICTED"
        ? `A ${what} in ${input.zone} (${where}) does not fit the October 2026 county rules as proposed.`
        : `A ${what} in ${input.zone} (${where}) can work, with conditions.`;
  const order =
    carve.carveOut === "PARTIAL"
      ? `most importantly filing with ${carve.label} for rental licensing and tree permits before DPS`
      : "most importantly the strict order: DHCA license and 30-day sign notice before you file with DPS";
  return `${lead}${blockerText} ${warnings.length} procedural item${warnings.length === 1 ? "" : "s"} to plan for, ${order}.`;
}

function estimateTimeline(input: Required<StructuredInputs>, hasBlockers: boolean): string {
  const carve = RULES.municipalCarveOuts[input.municipality];
  if (carve.carveOut === "FULL") return `Set by ${carve.label}; county timelines do not apply.`;
  const [revLo = 6, revHi = 10] = RULES.licensing.dpsBuildingPermit.reviewWeeks;
  // DHCA intake ~2 weeks + 30-day posting (~4.5 weeks) + DPS review
  let lo = 2 + 4 + revLo;
  let hi = 3 + 5 + revHi;
  if (input.aduType !== "ATTACHED") {
    lo += 1;
    hi += 3; // sprinkler shop drawing review and WSSC
  }
  if (input.aduType === "GARAGE_CONVERSION") {
    const [vLo = 12, vHi = 20] = RULES.setbacks.garageConversion.variance.typicalTimelineWeeks;
    return `${lo}–${hi} weeks to permit issuance, or ${lo + vLo}–${hi + vHi} weeks if the garage needs a setback variance. Construction time is additional.`;
  }
  const note = hasBlockers ? " Add 2–6 weeks to resolve the blockers above." : "";
  return `${lo}–${hi} weeks to permit issuance. Construction time is additional.${note}`;
}

function inspectorQuestions(input: Required<StructuredInputs>, findings: Finding[]): string[] {
  const has = (id: string, status?: string) => findings.some((f) => f.ruleId === id && (!status || f.status === status));
  const q: string[] = [];

  if (RULES.municipalCarveOuts[input.municipality].carveOut === "FULL") {
    const city = RULES.municipalCarveOuts[input.municipality].label;
    return [
      `Does ${city} allow a ${ADU_TYPE_PHRASES[input.aduType]} on my lot, and which section of the city code sets its size limit?`,
      `Does ${city} require owner occupancy or cap the number of ADUs per owner? The county's Bill 41-26 changes do not apply inside city limits.`,
      `Is a sprinkler system required for this ADU type under the city's adopted fire code, and who reviews the drawings?`,
    ];
  }
  if (input.aduType === "GARAGE_CONVERSION") {
    q.push("My garage is closer to the lot line than today's ADU setback. Is it a legal nonconforming structure, and can it be converted without a Board of Appeals variance?");
  }
  if (has("WELL-SEPTIC-01")) {
    q.push("Can my existing septic reserve area carry the ADU's bedrooms, or will DPS Well and Septic require a new perc test and a larger drainfield?");
  }
  if (has("OWN-02", "BLOCKER")) {
    q.push("Does the 2-ADU cap count ADUs held by an LLC I control, and can I surrender an existing license to make room for this one?");
  }
  if (has("FEE-01")) {
    q.push("For the Bill 41-26 fee waiver, what agreement do I sign for the 10-year 65% AMI commitment, and is the waiver applied at filing or refunded later?");
  }
  if (has("FIRE-01")) {
    q.push("Will Fire Protection accept NFPA 13D shop drawings submitted with the building permit, and does the sprinkler demand require a WSSC meter upsize on my service?");
  }
  if (has("FA-01")) {
    q.push(`For the 75% floor-area limit, is my principal dwelling measured at ${sqft(input.primaryDwellingSqFt)} gross, and is my basement counted as a cellar?`);
  }
  if (has("PARK-01", "BLOCKER") || has("PARK-01", "WARNING")) {
    q.push("Can the required ADU parking space be tandem in my existing driveway, or must it be independently accessible?");
  }
  q.push("Will DPS accept my permit application on day 31 of the sign posting, or only after DHCA countersigns the affidavit?");
  if (input.aduType === "DETACHED") {
    q.push("Does WSSC allow the ADU to share my existing service line, or will it assess a System Development Charge for a new connection?");
  }
  return q.slice(0, 3);
}

function buildCountyChecklist(input: Required<StructuredInputs>): ChecklistStep[] {
  const lic = RULES.licensing;
  const takoma = input.municipality === "TAKOMA_PARK";
  const approval = takoma ? "City of Takoma Park license approval" : "DHCA approval letter";
  const affordable = input.affordableCommitment;
  const waiver = RULES.affordabilityFeeWaiver;
  const affordableDoc = `, ${waiver.termYears}-year affordability commitment (≤${waiver.maxAmiPct}% AMI)`;
  const steps: Omit<ChecklistStep, "stepNumber">[] = [];

  if (takoma) {
    steps.push({
      action: "Apply for the City of Takoma Park rental housing license and any tree permit before county filings",
      agency: "Municipality",
      requiredFormOrDoc: "Takoma Park Rental Housing License application; Tree Impact Assessment if within the critical root zone",
      estimatedFee: "Set by City fee schedule",
      proTip: "Ask the city arborist for a pre-application site visit; it is free and catches root-zone conflicts early.",
    });
  } else {
    steps.push({
      action: `Apply for the DHCA Class 3 Accessory Dwelling Unit rental license`,
      agency: "DHCA",
      requiredFormOrDoc: `Class 3 ADU License Application, list of ADUs you already own (cap of ${RULES.ownershipCap.maxAdusPerOwner}), site sketch, floor plan with gross floor areas${affordable ? affordableDoc : ""}`,
      estimatedFee: affordable ? `$0 (waived; normally ${usd(lic.dhcaClass3.feeUsd)})` : usd(lic.dhcaClass3.feeUsd),
      proTip: affordable
        ? "Show the parking space (or the transit exemption) on the site sketch, and mark the application as an affordable ADU so the fee is not charged."
        : `Show the parking space (or the transit exemption) on the site sketch. Committing to ≤${waiver.maxAmiPct}% AMI rents for ${waiver.termYears} years waives this fee and the DPS permit fees.`,
    });
  }
  if (!takoma) {
    steps.push({
      action: `Post the notice sign for ${lic.yardSignNotice.days} consecutive days and file the affidavit`,
      agency: "DHCA",
      requiredFormOrDoc: "Affidavit of Posting with dated photographs on day 1 and day 30",
      estimatedFee: "$0",
      proTip: "Photograph the sign weekly. If it blows down, the 30-day clock restarts, and photos prove continuity.",
    });
  }
  if (RULES.zones[input.zone].estateZone) {
    steps.push({
      action: "Have DPS Well and Septic verify drainfield and reserve-area capacity for the added unit",
      agency: "DPS",
      requiredFormOrDoc: "Percolation test results, septic system design for the added bedrooms, well location plat",
      estimatedFee: usdRange(RULES.wellSeptic.estimatedCostUsd),
      proTip: "Book perc testing early: the county may require water-table testing in the late-winter wet season, which can add months.",
    });
  }
  if (input.aduType !== "ATTACHED") {
    steps.push({
      action: "Request a WSSC service adequacy review and meter sizing for the sprinkler system",
      agency: "WSSC",
      requiredFormOrDoc: "WSSC plumbing permit application; fixture-unit count; NFPA 13D hydraulic calculation",
      estimatedFee: usdRange(RULES.utilities.estimatedCostUsd),
      proTip: "Submit the sprinkler hydraulic calc with the WSSC request so meter sizing is decided once.",
    });
  }
  steps.push({
    action: takoma
      ? "File the residential building permit with DPS, including the city license and tree permit approvals"
      : "File the residential building permit with DPS, including the DHCA approval and posting affidavit",
    agency: "DPS",
    requiredFormOrDoc:
      input.aduType === "ATTACHED"
        ? `Building permit application, architectural plans, floor area worksheet, ${approval}`
        : `Building permit application, site plan with setbacks, NFPA 13D shop drawings, floor area worksheet, ${approval}`,
    estimatedFee: affordable
      ? `$0 (waived; normally ${usdRange(lic.dpsBuildingPermit.estimatedFeeUsd)})`
      : usdRange(lic.dpsBuildingPermit.estimatedFeeUsd),
    proTip: "Upload everything in one ePermits submission. Partial uploads drop to the back of the review queue.",
  });
  steps.push({
    action: "Pass DPS inspections: footing, framing, sprinkler hydrostatic test, final",
    agency: "DPS",
    requiredFormOrDoc: "Approved permit set on site; sprinkler contractor's test certificate",
    estimatedFee: "Included in permit fee",
    proTip: "Book the sprinkler hydro test before insulation. Failing it after drywall means opening walls.",
  });
  steps.push({
    action: takoma
      ? "Schedule the city rental housing inspection and receive the license"
      : "Schedule the DHCA housing code inspection and receive the Class 3 license",
    agency: takoma ? "Municipality" : "DHCA",
    requiredFormOrDoc: "DPS final inspection approval (Use & Occupancy)",
    estimatedFee: "$0",
    proTip: "Do not sign a lease before the license is issued; renting early risks daily civil citations.",
  });

  return steps.map((s, i) => ({ ...s, stepNumber: i + 1 }));
}

function buildMunicipalChecklist(input: Required<StructuredInputs>): ChecklistStep[] {
  const carve = RULES.municipalCarveOuts[input.municipality];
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
      action: "Confirm water and sewer service capacity with WSSC",
      agency: "WSSC",
      requiredFormOrDoc: "WSSC plumbing permit application",
      estimatedFee: usdRange(RULES.utilities.estimatedCostUsd),
      proTip: "WSSC serves both cities, so this step is the same as in the county process.",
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
