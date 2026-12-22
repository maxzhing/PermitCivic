"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { EASE_OUT } from "@/lib/motion";
import type { PlaceOption } from "@/lib/places";
import { useMode } from "./ModeContext";
import { startLabel } from "./PlacePicker";

/** Tile-grid map of the United States: [code, name, column, row]. Every state is one equal square. */
const TILES: readonly (readonly [string, string, number, number])[] = [
  ["AK", "Alaska", 0, 0], ["ME", "Maine", 10, 0],
  ["VT", "Vermont", 9, 1], ["NH", "New Hampshire", 10, 1],
  ["WA", "Washington", 0, 2], ["ID", "Idaho", 1, 2], ["MT", "Montana", 2, 2], ["ND", "North Dakota", 3, 2], ["MN", "Minnesota", 4, 2], ["IL", "Illinois", 5, 2], ["WI", "Wisconsin", 6, 2], ["MI", "Michigan", 7, 2], ["NY", "New York", 8, 2], ["RI", "Rhode Island", 9, 2], ["MA", "Massachusetts", 10, 2],
  ["OR", "Oregon", 0, 3], ["NV", "Nevada", 1, 3], ["WY", "Wyoming", 2, 3], ["SD", "South Dakota", 3, 3], ["IA", "Iowa", 4, 3], ["IN", "Indiana", 5, 3], ["OH", "Ohio", 6, 3], ["PA", "Pennsylvania", 7, 3], ["NJ", "New Jersey", 8, 3], ["CT", "Connecticut", 9, 3],
  ["CA", "California", 0, 4], ["UT", "Utah", 1, 4], ["CO", "Colorado", 2, 4], ["NE", "Nebraska", 3, 4], ["MO", "Missouri", 4, 4], ["KY", "Kentucky", 5, 4], ["WV", "West Virginia", 6, 4], ["VA", "Virginia", 7, 4], ["MD", "Maryland", 8, 4], ["DE", "Delaware", 9, 4],
  ["AZ", "Arizona", 1, 5], ["NM", "New Mexico", 2, 5], ["KS", "Kansas", 3, 5], ["AR", "Arkansas", 4, 5], ["TN", "Tennessee", 5, 5], ["NC", "North Carolina", 6, 5], ["SC", "South Carolina", 7, 5], ["DC", "Washington, D.C.", 8, 5],
  ["OK", "Oklahoma", 3, 6], ["LA", "Louisiana", 4, 6], ["MS", "Mississippi", 5, 6], ["AL", "Alabama", 6, 6], ["GA", "Georgia", 7, 6],
  ["HI", "Hawaii", 0, 7], ["TX", "Texas", 3, 7], ["FL", "Florida", 8, 7],
];

/** One hue, darker where more is covered. */
const LEVEL = {
  full: "bg-ink text-white hover:bg-ink-2",
  state: "bg-[#CBD5E1] text-ink hover:bg-[#B6C2D2]",
  none: "bg-card text-muted ring-1 ring-inset ring-hairline",
} as const;

export function CoverageMap({ places }: { places: readonly PlaceOption[] }) {
  const { openPlace } = useMode();
  const [picked, setPicked] = useState("MD");
  const inState = (code: string) => places.filter((p) => p.state === code);
  const level = (code: string): keyof typeof LEVEL => {
    const here = inState(code);
    return here.some((p) => p.kind === "LOCAL") ? "full" : here.length ? "state" : "none";
  };
  const name = TILES.find((t) => t[0] === picked)![1];
  const here = inState(picked);

  return (
    <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr] lg:items-start">
      <div>
        <div role="group" aria-label="States with a check" className="mx-auto grid max-w-[620px] gap-[3px] sm:gap-1.5" style={{ gridTemplateColumns: "repeat(11, minmax(0, 1fr))" }} data-testid="coverage-map">
          {TILES.map(([code, label, x, y]) => {
            const l = level(code);
            const pos = { gridColumn: x + 1, gridRow: y + 1 };
            const base = `grid aspect-square place-items-center rounded-[5px] text-[11px] font-semibold sm:rounded-lg sm:text-[13px] ${LEVEL[l]}`;
            return l === "none" ? (
              <span key={code} style={pos} className={base} title={`${label}: no check yet`} aria-hidden>
                {code}
              </span>
            ) : (
              <button
                key={code}
                type="button"
                style={pos}
                onClick={() => setPicked(code)}
                title={`${label}: ${l === "full" ? "full lot check" : "state law check"}`}
                aria-label={`${label}: ${l === "full" ? "full lot check" : "state law check"}`}
                aria-pressed={picked === code}
                className={`${base} cursor-pointer transition-[background-color,box-shadow] duration-150 ${picked === code ? "shadow-[0_0_0_2px_#FAF9F6,0_0_0_4px_#059669]" : ""}`}
              >
                {code}
              </button>
            );
          })}
        </div>
        <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] text-ink-2" aria-label="Legend">
          <li className="inline-flex items-center gap-2">
            <span className="size-3.5 rounded-[4px] bg-ink" aria-hidden /> Full lot check
          </li>
          <li className="inline-flex items-center gap-2">
            <span className="size-3.5 rounded-[4px] bg-[#CBD5E1]" aria-hidden /> State law check
          </li>
          <li className="inline-flex items-center gap-2">
            <span className="size-3.5 rounded-[4px] bg-card ring-1 ring-inset ring-hairline" aria-hidden /> Not yet
          </li>
        </ul>
      </div>

      <div className="rounded-2xl border border-hairline bg-card p-5 sm:p-6" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={picked} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.2, ease: EASE_OUT }}>
            <h3 className="text-[18px] font-semibold tracking-[-0.01em]">{name}</h3>
            <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
              {here.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => openPlace(p.id)} className="group flex w-full items-center gap-3 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-medium text-ink group-hover:underline group-hover:underline-offset-[3px]">{p.kind === "STATE" ? `Anywhere else in ${p.label}` : p.label}</span>
                      <span className="block text-[12.5px] text-muted">
                        {p.kind === "STATE" ? "State law check" : "Full lot check"}
                        {p.startsOn ? `, law starts ${startLabel(p.startsOn)}` : ""}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
