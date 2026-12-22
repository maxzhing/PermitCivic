"use client";

import { useDeferredValue, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring, type Variants } from "framer-motion";
import {
  ArrowRight,
  BadgePercent,
  Building2,
  Droplets,
  Gavel,
  HardHat,
  House,
  Landmark,
  LayoutGrid,
  Ruler,
  ScanText,
  ScrollText,
  Search,
  ShowerHead,
  X,
} from "lucide-react";
import { EASE_OUT, PRESS } from "@/lib/motion";
import { useMode } from "./ModeContext";

interface Concept {
  term: string;
  body: string;
  /** Extra words people might search for that are not in the text. */
  keywords: string;
  Icon: typeof House;
}

// Written for a 5th-grade reading level: short sentences, everyday comparisons, no unexplained acronyms.
const CONCEPTS: readonly Concept[] = [
  {
    term: "ADU (Accessory Dwelling Unit)",
    body: "A second, smaller home on your lot: a backyard cottage, a basement apartment or a converted garage.",
    keywords: "granny flat in-law suite cottage second unit",
    Icon: House,
  },
  {
    term: "ZTA 26-06 & Ordinance 20-36 (Oct 2026 Law)",
    body: "Montgomery County's update of October 5, 2026. It dropped the 1,200 sq ft cap: an ADU can be up to 75% of the size of your main house. Backyard ADUs follow your zone's setback, height and coverage rules for garages and sheds.",
    keywords: "zoning text amendment law size limit 75 percent",
    Icon: ScrollText,
  },
  {
    term: "Bill 41-26 (passed over a veto Dec 1, 2026)",
    body: "A new county law that ends the rule that an owner must live there, and limits each owner to 2 ADUs. It is not in effect yet (likely early 2027). Until then, an owner must live in the house or the ADU.",
    keywords: "owner occupancy veto council landlord cap",
    Icon: Gavel,
  },
  {
    term: "Setbacks (5 ft is only the starting point)",
    body: "How far a building must sit from the property line. In R-60 and R-90 it starts at 5 feet and grows with height and length: a 20-foot-tall cottage needs at least 15 feet.",
    keywords: "distance property line yard spacing variance",
    Icon: Ruler,
  },
  {
    term: "Lot Coverage (15% to 35%)",
    body: "How much of your lot buildings can cover. On a 10,000 sq ft lot with a 35% limit, the house and cottage together can cover 3,500 sq ft.",
    keywords: "footprint roof yard percent",
    Icon: LayoutGrid,
  },
  {
    term: "DHCA (Dept. of Housing & Community Affairs)",
    body: "The county's rental licensing office. Apply here first ($615), post their sign for at least 30 days, and get inspected. They inspect again at the end and issue the license.",
    keywords: "license rental sign notice landlord fee",
    Icon: Building2,
  },
  {
    term: "DPS (Dept. of Permitting Services)",
    body: "The county office that reviews plans, issues building permits and inspects the work.",
    keywords: "building permit inspection inspector blueprints well septic",
    Icon: HardHat,
  },
  {
    term: "WSSC Water",
    body: "The water and sewer utility. It issues plumbing permits and decides whether your water line can serve a second unit.",
    keywords: "water sewer pipe meter utility",
    Icon: Droplets,
  },
  {
    term: "NFPA 13D Fire Sprinklers",
    body: "Home fire sprinklers. The county requires them in every detached ADU. A basement or attached ADU needs them only if the house has them.",
    keywords: "sprinkler fire safety",
    Icon: ShowerHead,
  },
  {
    term: "65% AMI Affordable Fee Waiver",
    body: "AMI is Area Median Income. Once Bill 41-26 takes effect, renting to a household at or below 65% of AMI for 10 years waives the DHCA and DPS fees.",
    keywords: "affordable rent income fee waiver discount",
    Icon: BadgePercent,
  },
  {
    term: "Cities with their own rules",
    body: "Rockville and Gaithersburg have their own zoning. Rockville has its own check here. Takoma Park uses county zoning but issues its own rental licenses. Barnesville, Brookeville, Laytonsville, Poolesville and Washington Grove also run their own zoning.",
    keywords: "city jurisdiction municipality carve-out",
    Icon: Landmark,
  },
  {
    term: "OCR (Optical Character Recognition)",
    body: "Software that reads text from scanned pages. Many Board of Appeals rulings are scans, so we read them this way.",
    keywords: "scan scanned pdf tesseract variance",
    Icon: ScanText,
  },
];

const STEPS = [
  { title: "Survey & Design", detail: "A survey, then drawings.", time: "6–12 weeks" },
  { title: "DHCA Application, Sign & Inspection", detail: "Apply ($615), post the sign for 30 days, get the inspection report.", time: "6–8 weeks" },
  { title: "DPS & WSSC Permits", detail: "File for the building permit with DHCA's report.", time: "6–10 weeks" },
  { title: "Build, Inspect, License", detail: "Pass DPS inspections, then DHCA issues the license.", time: "Months" },
] as const;

const grid: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.065 } } };
/** The 12 cards stack into a ~2,700 px column on phones; start the reveal when its top is in view. */
const LIST_VIEWPORT = { once: true, margin: "0px 0px -60px 0px" } as const;
const SETTLED = { opacity: 1, y: 0, transition: { duration: 0 } };

const card: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_OUT } },
};

function highlight(text: string, q: string): React.ReactNode {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-pass/15 px-0.5 text-ink">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export function SimpleGuide() {
  const { selectMode } = useMode();
  const [query, setQuery] = useState("");
  // After the first staggered reveal, cards that come back when a search is cleared appear at once.
  const [revealed, setRevealed] = useState(false);
  const deferred = useDeferredValue(query.trim());
  const needle = deferred.toLowerCase();
  const settled = revealed || needle !== "";
  const visible = needle
    ? CONCEPTS.filter((c) => `${c.term} ${c.body} ${c.keywords}`.toLowerCase().includes(needle))
    : CONCEPTS;

  return (
    <div className="grid gap-8">
      {/* Hero banner */}
      <section className="overflow-hidden rounded-2xl border border-hairline bg-card">
        <div className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1fr_320px] md:items-end">
          <div>
            <p className="text-[13px] font-medium text-[#047857]">Simple Guide</p>
            <h2 className="mt-2 max-w-[22ch] text-[clamp(1.6rem,3.4vw,2.4rem)] font-semibold leading-[1.1] tracking-[-0.025em]">
              No confusing legal words.
            </h2>
            <p className="mt-3 max-w-[56ch] text-[17px] leading-relaxed text-ink-2">
              Every term on this site, in plain English.
            </p>
          </div>
          <label className="relative block">
            <span className="sr-only">Search the guide</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            {/* type="text": a search input adds the browser's own clear icon next to ours. */}
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
              placeholder="Search terms"
              className="h-12 w-full rounded-xl border border-hairline bg-canvas pl-10 pr-10 text-[15px] outline-none transition-colors placeholder:text-[#94A3B8] focus:border-ink"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
        </div>
      </section>

      {/* Concept cards */}
      <section aria-label="Terms explained">
        <p className="mb-3 text-[13px] text-muted" aria-live="polite">
          {needle ? `${visible.length} of ${CONCEPTS.length} terms match “${deferred}”` : `${CONCEPTS.length} terms explained`}
        </p>
        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] px-6 py-10 text-center">
            <p className="text-[15px] font-medium">No term matches “{deferred}”.</p>
            <p className="mt-1 text-[14px] text-muted">Try a shorter word, like setback, fee, water or license.</p>
          </div>
        ) : null}
        {/* Stays mounted while a search shows nothing, so the reveal never replays. */}
        <motion.ul
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          variants={grid}
          initial="hidden"
          whileInView="show"
          viewport={LIST_VIEWPORT}
        >
          {/* No layout or exit animation: filtering snaps, so a leaving card never overlaps the
              ones taking its place. Only the first reveal is staggered; once it has played, or as
              soon as someone searches, cards are pinned fully visible with no transition. */}
          {visible.map(({ term, body, Icon }, i) => (
            <motion.li
              key={term}
              variants={card}
              initial={settled ? false : undefined}
              animate={settled ? SETTLED : undefined}
              // The list itself animates nothing, so it reports "complete" at once; the last card
              // finishing its "show" entrance is the real end of the reveal.
              onAnimationComplete={
                !settled && i === visible.length - 1 ? (def) => def === "show" && setRevealed(true) : undefined
              }
              whileHover={{ y: -3, transition: { duration: 0.16 } }}
              className="flex flex-col rounded-2xl border border-hairline bg-card p-5 transition-colors duration-150 hover:border-ink/25"
            >
              <span className="grid size-10 place-items-center rounded-xl bg-canvas text-ink ring-1 ring-hairline">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 text-[16px] font-semibold leading-snug">{highlight(term, deferred)}</h3>
              <p className="mt-2 text-[15px] leading-[1.65] text-ink-2">{highlight(body, deferred)}</p>
            </motion.li>
          ))}
        </motion.ul>
      </section>

      <Timeline onDone={() => selectMode("workbench", { scroll: true })} />
    </div>
  );
}

function Timeline({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 55%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 220, damping: 30, restDelta: 0.001 });
  const [reached, setReached] = useState(0);
  // Only re-render when a step is reached, not on every scroll frame.
  useMotionValueEvent(progress, "change", (v) => {
    const next = v > 0.92 ? 4 : v > 0.62 ? 3 : v > 0.3 ? 2 : v > 0.02 ? 1 : 0;
    setReached((r) => (r === next ? r : next));
  });

  return (
    <section ref={ref} aria-labelledby="timeline-h" className="rounded-2xl border border-hairline bg-card p-6 sm:p-8">
      <h2 id="timeline-h" className="text-[clamp(1.3rem,2.4vw,1.75rem)] font-semibold tracking-[-0.02em]">
        The 4 big steps, in order
      </h2>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-2">
        DHCA comes before DPS. Times are rough estimates.
      </p>

      <div className="relative mt-8">
        {/* Horizontal track (md+) */}
        <div aria-hidden className="absolute left-[12.5%] right-[12.5%] top-5 hidden h-[3px] rounded-full bg-hairline md:block">
          <motion.div className="h-full origin-left rounded-full bg-pass" style={{ scaleX: progress }} />
        </div>
        {/* Vertical track (mobile) */}
        <div aria-hidden className="absolute bottom-6 left-5 top-5 w-[3px] rounded-full bg-hairline md:hidden">
          <motion.div className="w-full origin-top rounded-full bg-pass" style={{ scaleY: progress, height: "100%" }} />
        </div>

        <ol className="relative grid gap-8 md:grid-cols-4 md:gap-6">
          {STEPS.map((s, i) => {
            const done = reached > i;
            return (
              <li key={s.title} className="grid grid-cols-[40px_1fr] gap-4 md:grid-cols-1 md:justify-items-center md:text-center">
                <motion.span
                  animate={{ scale: done ? 1 : 0.94 }}
                  transition={{ type: "spring", stiffness: 420, damping: 26 }}
                  className={`relative grid size-10 place-items-center rounded-full border-2 font-mono text-[14px] font-semibold transition-colors duration-300 ${
                    done ? "border-pass bg-pass text-white" : "border-hairline bg-card text-muted"
                  }`}
                >
                  {i + 1}
                </motion.span>
                <div>
                  <h3 className="text-[16px] font-semibold">{s.title}</h3>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-ink-2">{s.detail}</p>
                  <p className="mt-1.5 font-mono text-[12px] text-muted">{s.time}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-8 flex justify-center">
        <motion.button
          type="button"
          onClick={onDone}
          {...PRESS}
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-ink px-6 text-[15px] font-semibold text-white hover:bg-ink-2"
        >
          Check my lot
          <ArrowRight className="size-4" aria-hidden />
        </motion.button>
      </div>
    </section>
  );
}
