import { memo } from "react";
import type { AduType, ZoneId } from "@/lib/types";

/** Principal-dwelling front setbacks by zone (ft), used only to place the house in the drawing. */
const FRONT_SETBACK: Record<ZoneId, number> = { "R-60": 25, "R-90": 30, "R-200": 40 };

interface Props {
  zone: ZoneId;
  aduType: AduType;
  aduSqFt: number;
  primarySqFt: number;
  lotSqFt: number;
  sideSetbackFt: number;
  rearSetbackFt: number;
  legacyGarageSetbackFt: number;
}

const W = 240;
const H = 300;
const PAD = 22;

/**
 * A schematic, to-scale site plan: lot (assumed 1:2 frontage to depth), principal dwelling,
 * ADU footprint and the zone's ADU setback envelope. Redraws as parameters change.
 */
export const SitePlan = memo(function SitePlan(p: Props) {
  const lot = Math.max(p.lotSqFt, 1500);
  const frontage = Math.sqrt(lot / 2);
  const depth = frontage * 2;
  const scale = Math.min((W - PAD * 2) / frontage, (H - PAD * 2 - 14) / depth);
  const lw = frontage * scale;
  const ld = depth * scale;
  const x0 = (W - lw) / 2;
  const y0 = PAD;
  const ft = (n: number) => n * scale;
  const r = (n: number) => Math.round(n * 10) / 10;

  // Principal dwelling: two-story assumption, footprint = area / 2, 1:0.8 proportion.
  const houseFoot = Math.max(p.primarySqFt / 2, 400);
  const hw = Math.min(Math.sqrt(houseFoot / 0.8), frontage - 16);
  const hd = houseFoot / hw;
  const hx = x0 + (lw - ft(hw)) / 2;
  const hy = y0 + ld - ft(FRONT_SETBACK[p.zone]) - ft(hd);

  // ADU envelope: inside side and rear setbacks, behind the house.
  const ex = x0 + ft(p.sideSetbackFt);
  const ey = y0 + ft(p.rearSetbackFt);
  const ew = lw - ft(p.sideSetbackFt) * 2;
  const eh = Math.max(hy - 6 - ey, 0);

  const aduSide = Math.sqrt(Math.max(p.aduSqFt, 0));
  const isGarage = p.aduType === "GARAGE_CONVERSION";
  const isAttached = p.aduType === "ATTACHED";
  const aw = ft(Math.min(aduSide * 1.25, frontage));
  const ah = ft(p.aduSqFt > 0 ? p.aduSqFt / Math.min(aduSide * 1.25, frontage) : 0);
  const ax = isGarage ? x0 + ft(p.legacyGarageSetbackFt) : ex + ew - aw;
  const ay = isGarage ? hy - ah - 10 : ey;
  const fits = !isAttached && (isGarage ? p.legacyGarageSetbackFt >= p.sideSetbackFt : aw <= ew + 0.5 && ah <= eh + 0.5);

  const aduStroke = isAttached ? "#334155" : fits ? "#059669" : "#E11D48";
  const aduFill = isAttached ? "url(#hatch)" : fits ? "rgba(5,150,105,0.12)" : "rgba(225,29,72,0.10)";

  return (
    <figure className="select-none">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Schematic site plan, ${p.zone} lot of ${Math.round(lot).toLocaleString()} square feet`}>
        <defs>
          <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="5" stroke="#334155" strokeWidth="1" opacity="0.35" />
          </pattern>
        </defs>
        {/* Lot */}
        <rect x={r(x0)} y={r(y0)} width={r(lw)} height={r(ld)} fill="#fff" stroke="#0F172A" strokeWidth="1.25" />
        {/* ADU setback envelope */}
        {!isAttached && eh > 0 ? (
          <rect x={r(ex)} y={r(ey)} width={r(Math.max(ew, 0))} height={r(eh)} fill="none" stroke="#64748B" strokeDasharray="3 3" strokeWidth="0.9" />
        ) : null}
        {/* Principal dwelling */}
        <rect x={r(hx)} y={r(hy)} width={r(ft(hw))} height={r(ft(hd))} fill="#E2E8F0" stroke="#334155" strokeWidth="1" />
        <text x={r(hx + ft(hw) / 2)} y={r(hy + ft(hd) / 2 + 3)} textAnchor="middle" className="fill-ink-2 font-mono" fontSize="8">
          house
        </text>
        {/* ADU */}
        {p.aduSqFt > 0 ? (
          isAttached ? (
            <rect x={r(hx)} y={r(hy + ft(hd) * 0.55)} width={r(ft(hw) * 0.55)} height={r(ft(hd) * 0.45)} fill={aduFill} stroke={aduStroke} strokeWidth="1" />
          ) : (
            <g>
              <rect x={r(ax)} y={r(ay)} width={r(aw)} height={r(ah)} fill={aduFill} stroke={aduStroke} strokeWidth="1.25" />
              <text x={r(ax + aw / 2)} y={r(ay + ah / 2 + 3)} textAnchor="middle" fontSize="8" className="font-mono" fill={aduStroke}>
                ADU
              </text>
            </g>
          )
        ) : null}
        {/* Side setback dimension */}
        {!isAttached ? (
          <g className="font-mono" fontSize="7.5" fill="#64748B">
            <line x1={r(x0)} y1={r(y0 + 8)} x2={r(ex)} y2={r(y0 + 8)} stroke="#64748B" strokeWidth="0.75" />
            <text x={r(ex + 3)} y={r(y0 + 10.5)}>{p.sideSetbackFt}′</text>
            <text x={r(x0 + lw - 3)} y={r(ey - 2.5)} textAnchor="end">
              rear {p.rearSetbackFt}′
            </text>
          </g>
        ) : null}
        {/* Street */}
        <line x1={r(x0 - 8)} y1={r(y0 + ld + 9)} x2={r(x0 + lw + 8)} y2={r(y0 + ld + 9)} stroke="#94A3B8" strokeWidth="1" strokeDasharray="8 4" />
        <text x={W / 2} y={r(y0 + ld + 20)} textAnchor="middle" fontSize="7.5" className="font-mono" fill="#94A3B8">
          street, {Math.round(frontage)}′ frontage
        </text>
      </svg>
      <figcaption className="mt-2 text-[11.5px] leading-snug text-muted">
        Schematic only. Assumes a 1:2 lot and a two-story house; dashed line is the {p.zone} ADU setback envelope.
      </figcaption>
    </figure>
  );
});
