"use client";

import { memo, useEffect, useId, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { COVERAGE_EXCEEDS_LOT, estimateCoverage, formatCoveragePct } from "@/lib/coverage";
import { EASE_OUT, SPRING_FOLLOW } from "@/lib/motion";
import type { AduType, ZoneId } from "@/lib/types";

/** Principal-dwelling front setbacks (ft), used only to place the house in the drawing. */
const FRONT_SETBACK: Record<ZoneId, number> = {
  "R-40": 25,
  "R-60": 25,
  "R-90": 30,
  "R-200": 40,
  "RE-1": 50,
  "RE-2": 50,
  "RE-2C": 50,
};

interface Props {
  /** Zone name; Montgomery County zones also set the front setback used to place the house. */
  zone: string;
  /** Front setback in feet for zones outside the table above (drawing only). */
  frontSetbackFt?: number;
  aduType: AduType;
  aduSqFt: number;
  primarySqFt: number;
  lotSqFt: number;
  sideSetbackFt: number;
  rearSetbackFt: number;
  /** null when the zone sets no lot coverage cap. */
  maxCoveragePct: number | null;
  legacyGarageSetbackFt: number;
  /** Real lot width, when known; the drawing then has the lot's true proportions. */
  lotWidthFt?: number;
  /** Real house footprint, when known; half the floor area otherwise. */
  houseFootprintSqFt?: number;
  /** The code leaves the unit out of lot coverage. */
  coverageExcludesUnit?: boolean;
  /** Longest name the unit gets in the drawing. */
  unitLabel?: string;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const W = 240;
const H = 300;
const PAD = 18;
const LOT_MIN = 3000;
const LOT_MAX = 130000;
const ROSE = "#E11D48";
const EMERALD = "#059669";
const SLATE = "#334155";

const r1 = (n: number) => Math.round(n * 10) / 10;
const box = (x: number, y: number, width: number, height: number): Box => ({
  x: r1(x),
  y: r1(y),
  width: r1(Math.max(width, 0)),
  height: r1(Math.max(height, 0)),
});

/** framer-motion maps x/y to transforms on SVG; attrX/attrY animate the real attributes. */
const attrs = (b: Box) => ({ attrX: b.x, attrY: b.y, width: b.width, height: b.height });

/**
 * Schematic site plan: lot (1:2 frontage to depth), principal dwelling, ADU footprint and the
 * zone's ADU setback envelope. Lots are drawn at a size that grows with their area (log scale),
 * so switching between a 4,000 sq ft R-40 lot and a 2-acre RE-2 lot visibly morphs the plan.
 */
export const SitePlan = memo(function SitePlan(p: Props) {
  const maskId = useId().replace(/:/g, "");
  const reduce = useReducedMotion();

  const lot = Math.max(p.lotSqFt, 1500);
  // A lot wider than 1.6 times its depth, or narrower than an eighth, is drawn at that limit.
  const known = p.lotWidthFt && p.lotWidthFt > 0 ? Math.min(Math.max(p.lotWidthFt, Math.sqrt(lot / 8)), Math.sqrt(lot * 1.6)) : 0;
  const frontage = known || Math.sqrt(lot / 2);
  const depth = lot / frontage;
  const t = Math.min(1, Math.max(0, (Math.log(lot) - Math.log(LOT_MIN)) / (Math.log(LOT_MAX) - Math.log(LOT_MIN))));
  const fill = known ? 0.82 + 0.18 * t : 0.62 + 0.38 * t; // share of the drawing box the lot occupies
  const maxH = H - PAD * 2 - 16;
  const scale = Math.min((maxH * fill) / depth, ((W - PAD * 2) * (known ? 0.55 + 0.45 * t : fill)) / frontage); // px per ft
  const ld = depth * scale;
  const lw = frontage * scale;
  const x0 = (W - lw) / 2;
  const y0 = PAD + (maxH - ld) / 2;
  const ft = (n: number) => n * scale;

  // COV-01, same estimate as the engine. The warning margin only matters for the audit text, so the
  // drawing reacts to the two over-limit states alone.
  const cov = estimateCoverage({
    aduType: p.coverageExcludesUnit ? "ATTACHED" : p.aduType,
    aduSqFt: p.aduSqFt,
    primarySqFt: p.primarySqFt,
    houseFootprintSqFt: p.houseFootprintSqFt,
    lotSqFt: p.lotSqFt,
    maxCoveragePct: p.maxCoveragePct ?? 100,
    warningMarginPctPoints: 0,
  });
  const exceedsLot = cov.state === "EXCEEDS_LOT";
  const overCoverage = exceedsLot || cov.state === "OVER_ZONE_CAP";

  // Principal dwelling: two-story assumption, footprint = area / 2, 1:0.8 proportion. Width stops
  // short of the side lot lines and depth at the front setback, so an oversized house fills the
  // lot instead of spilling out of the drawing.
  const houseFoot = Math.max(p.houseFootprintSqFt || p.primarySqFt / 2, 400);
  const hw = Math.min(Math.sqrt(houseFoot / 0.8), frontage < 30 ? frontage : frontage - 16);
  const front = p.frontSetbackFt ?? FRONT_SETBACK[p.zone as ZoneId] ?? 20;
  const hd = Math.min(houseFoot / hw, Math.max(depth - front - 4, 8));
  const house = box(x0 + (lw - ft(hw)) / 2, y0 + ld - ft(front) - ft(hd), ft(hw), ft(hd));

  // ADU envelope: inside side and rear setbacks, behind the house.
  const envelope = box(
    x0 + ft(p.sideSetbackFt),
    y0 + ft(p.rearSetbackFt),
    lw - ft(p.sideSetbackFt) * 2,
    house.y - 6 - (y0 + ft(p.rearSetbackFt)),
  );

  // When the house fills the lot there is no buildable area left to outline. Dropping the envelope
  // also keeps its spring from overshooting a zero height (negative <rect> heights are invalid).
  const showEnvelope = p.aduType !== "ATTACHED" && envelope.height >= 4 && envelope.width >= 4;
  const isGarage = p.aduType === "GARAGE_CONVERSION";
  const isAttached = p.aduType === "ATTACHED";
  // Prefer a 1.25-to-1 plan. When that is wider than the space between the setbacks, use a narrower,
  // deeper one (up to 1 to 2.2) if it fits, so the sketch does not call a buildable unit too big.
  const wide = Math.sqrt(Math.max(p.aduSqFt, 0)) * 1.25;
  const roomW = envelope.width / scale;
  const roomD = envelope.height / scale;
  const canNarrow = !isAttached && !isGarage && wide > roomW && roomW > 0 && roomW * roomW * 2.2 >= p.aduSqFt && p.aduSqFt / roomW <= roomD;
  const aduW = Math.min(canNarrow ? roomW : wide, frontage);
  const aduD = p.aduSqFt > 0 && aduW > 0 ? p.aduSqFt / aduW : 0;
  const adu = isAttached
    ? box(house.x, house.y + house.height * 0.55, house.width * 0.55, house.height * 0.45)
    : isGarage
      ? box(x0 + ft(p.legacyGarageSetbackFt), house.y - ft(aduD) - 10, ft(aduW), ft(aduD))
      : box(envelope.x + envelope.width - ft(aduW), envelope.y, ft(aduW), ft(aduD));

  const fitsEnvelope = isGarage
    ? p.legacyGarageSetbackFt >= p.sideSetbackFt
    : adu.width <= envelope.width + 0.5 && adu.height <= envelope.height + 0.5;
  const bad = overCoverage || (!isAttached && !fitsEnvelope);

  const aduStroke = bad ? ROSE : isAttached ? SLATE : EMERALD;
  const aduFill = bad ? "rgba(225,29,72,0.14)" : isAttached ? "rgba(51,65,85,0.16)" : "rgba(5,150,105,0.12)";
  const envelopeStroke = overCoverage ? ROSE : "#64748B";
  // The house itself turns rose when it is the problem: it covers the lot, or (attached ADU) its
  // footprint alone is over the zone cap.
  const houseBad = exceedsLot || (isAttached && overCoverage);
  const houseStroke = houseBad ? ROSE : SLATE;
  const houseFill = houseBad ? "rgba(225,29,72,0.18)" : "#E2E8F0";
  const badge = exceedsLot ? "FOOTPRINT EXCEEDS LOT AREA" : overCoverage ? "COVERAGE LIMIT EXCEEDED" : null;
  const pctText = formatCoveragePct(cov.coveragePct);
  const sq = (n: number) => `${Math.round(n).toLocaleString("en-US")} sq ft`;

  // On a zone change the envelope "draws in": a mask stroke runs from 0 to full length (420ms)
  // while the geometry springs from where it was. Lot, house and ADU changes only spring.
  const prev = useRef<{ zone: string; envelope: Box }>({ zone: p.zone, envelope });
  const drawFrom = prev.current.zone !== p.zone ? prev.current.envelope : null;
  useEffect(() => {
    prev.current = { zone: p.zone, envelope };
  });

  const spring = reduce ? { duration: 0 } : SPRING_FOLLOW;
  const color = { duration: 0.3, ease: EASE_OUT };

  return (
    <figure className="relative select-none">
      <AnimatePresence>
        {badge ? (
          <motion.span
            key={badge}
            role="status"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: reduce ? 1 : [1, 0.6, 1], scale: 1 }}
            exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.16, ease: EASE_OUT } }}
            transition={{
              scale: { duration: 0.2, ease: EASE_OUT },
              opacity: reduce ? { duration: 0.2 } : { duration: 1.4, repeat: Infinity, ease: "easeInOut" },
            }}
            className="absolute left-1/2 top-1 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-block px-2.5 py-1 font-mono text-[10.5px] font-semibold tracking-wide text-white shadow-[0_6px_16px_-6px_rgba(225,29,72,0.6)]"
          >
            {badge}
          </motion.span>
        ) : null}
      </AnimatePresence>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label={`Schematic site plan, ${p.zone} lot of ${Math.round(p.lotSqFt).toLocaleString()} square feet, estimated coverage ${pctText.replace("%", " percent")}${p.maxCoveragePct === null ? "" : ` of a ${p.maxCoveragePct} percent limit`}${exceedsLot ? `. ${COVERAGE_EXCEEDS_LOT}` : ""}`}
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            {showEnvelope ? (
              <motion.rect
                key={p.zone}
                fill="none"
                stroke="#fff"
                strokeWidth={6}
                initial={drawFrom && !reduce ? { ...attrs(drawFrom), pathLength: 0 } : { ...attrs(envelope), pathLength: 1 }}
                animate={{ ...attrs(envelope), pathLength: 1 }}
                transition={{ default: spring, pathLength: { duration: reduce ? 0 : 0.42, ease: EASE_OUT } }}
              />
            ) : null}
          </mask>
        </defs>

        {/* Lot */}
        <motion.rect
          fill="#fff"
          stroke="#0F172A"
          strokeWidth="1.25"
          initial={false}
          animate={attrs(box(x0, y0, lw, ld))}
          transition={spring}
        />

        {/* ADU setback envelope */}
        {showEnvelope ? (
          <motion.rect
            fill="none"
            strokeWidth="1"
            strokeDasharray="3 3"
            mask={`url(#${maskId})`}
            initial={false}
            animate={{ ...attrs(envelope), stroke: envelopeStroke }}
            transition={{ default: spring, stroke: color }}
          />
        ) : null}

        {/* Principal dwelling */}
        <motion.rect
          strokeWidth={houseBad ? 1.25 : 1}
          initial={false}
          animate={{ ...attrs(house), fill: houseFill, stroke: houseStroke }}
          transition={{ default: spring, fill: color, stroke: color }}
        />
        {/* Label inside the house when it fits, just below it when the lot is drawn small. */}
        <motion.text
          textAnchor="middle"
          fontSize="8"
          className="fill-ink-2 font-mono"
          initial={false}
          animate={{
            attrX: house.x + house.width / 2,
            attrY: house.width >= 30 ? house.y + house.height / 2 + 3 : house.y + house.height + 9,
          }}
          transition={spring}
        >
          house
        </motion.text>

        {/* ADU */}
        {p.aduSqFt > 0 ? (
          <>
            <motion.rect
              strokeWidth="1.25"
              initial={false}
              animate={{ ...attrs(adu), fill: aduFill, stroke: aduStroke }}
              transition={{ default: spring, fill: color, stroke: color }}
            />
            {!isAttached ? (
              <motion.text
                textAnchor="middle"
                fontSize="8"
                className="font-mono"
                initial={false}
                animate={{ attrX: adu.x + adu.width / 2, attrY: adu.y + adu.height / 2 + 3, fill: aduStroke }}
                transition={{ default: spring, fill: color }}
              >
                {p.unitLabel ?? "ADU"}
              </motion.text>
            ) : null}
          </>
        ) : null}

        {/* Setback label, above the lot so it never collides with the envelope or the ADU */}
        {!isAttached ? (
          <text x={r1(x0)} y={r1(y0 - 5)} className="font-mono" fontSize="7.5" fill="#64748B">
            ADU setbacks: {r1(p.sideSetbackFt)}′ side, {r1(p.rearSetbackFt)}′ rear
          </text>
        ) : null}

        {/* Street */}
        <line x1={r1(x0 - 8)} y1={r1(y0 + ld + 9)} x2={r1(x0 + lw + 8)} y2={r1(y0 + ld + 9)} stroke="#94A3B8" strokeWidth="1" strokeDasharray="8 4" />
        <text x={W / 2} y={r1(y0 + ld + 20)} textAnchor="middle" fontSize="7.5" className="font-mono" fill="#94A3B8">
          street, {Math.round(frontage)}′ frontage
        </text>
      </svg>

      <figcaption className="mt-2 grid gap-1 text-[11.5px] leading-snug text-muted">
        <span className={`font-mono tabular ${overCoverage ? "font-semibold text-[#BE123C]" : ""}`}>
          {p.maxCoveragePct === null
            ? `Covers ${pctText} of the lot; this zone sets no cap`
            : `Coverage ${pctText} of ${p.maxCoveragePct}% allowed${p.coverageExcludesUnit ? ", unit not counted" : ""}`}
        </span>
        {exceedsLot ? (
          <span className="font-mono tabular font-semibold text-[#BE123C]">
            Footprint {sq(cov.footprintSqFt)} on a {sq(cov.lotSqFt)} lot
          </span>
        ) : null}
        <span>
          Sketch only. {known ? "" : "Assumes a lot twice as deep as it is wide. "}
          {p.houseFootprintSqFt ? "" : "Assumes a two-story house. "}
          {isAttached ? "" : `Dashed line: where ${p.zone} setbacks let the unit stand.`}
        </span>
      </figcaption>
    </figure>
  );
});
