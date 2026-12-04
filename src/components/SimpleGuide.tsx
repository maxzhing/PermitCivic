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
    body: "A second, smaller home on the same lot as your main house—like a tiny cottage in your backyard, a finished basement apartment with its own door, or a garage turned into a studio apartment.",
    keywords: "granny flat in-law suite cottage second unit",
    Icon: House,
  },
  {
    term: "ZTA 26-06 & Ordinance 20-36 (Oct 2026 Law)",
    body: "The big rulebook update for Montgomery County that started on October 5, 2026. It deleted the old 1,200 sq ft size cap so your backyard house can now be up to 75% as big as your main house, and shrunk side/rear yard spacing to 5 feet in R-40, R-60, and R-90 neighborhoods.",
    keywords: "zoning text amendment law size limit 75 percent",
    Icon: ScrollText,
  },
  {
    term: "Bill 41-26 (Dec 1, 2026 Veto Override)",
    body: "The newest county law passed on December 1, 2026. Before this, the county forced you to live on the property yourself if you rented out an ADU. Now you don't have to live there—you can rent out both homes (up to 2 ADUs total per owner).",
    keywords: "owner occupancy veto council landlord cap",
    Icon: Gavel,
  },
  {
    term: "Setbacks (5 ft / 12 ft / 17 ft)",
    body: "The invisible 'no-build buffer zone' between your backyard cottage and your neighbor's fence. Think of it like personal space so roofs aren't touching the property line.",
    keywords: "distance property line yard spacing variance",
    Icon: Ruler,
  },
  {
    term: "Lot Coverage (10% to 35%)",
    body: "How much of your yard is allowed to have a roof over it. If you have a 10,000 sq ft yard with a 35% limit, your main house + backyard cottage combined can't cover more than 3,500 sq ft of grass.",
    keywords: "footprint roof yard percent",
    Icon: LayoutGrid,
  },
  {
    term: "DHCA (Dept. of Housing & Community Affairs)",
    body: "The county's landlord licensing office. You MUST get their $615 Class 3 license and put a notice sign in your front yard for 30 days BEFORE the building department will approve your construction permit.",
    keywords: "license rental sign notice landlord fee",
    Icon: Building2,
  },
  {
    term: "DPS (Dept. of Permitting Services)",
    body: "The county's building safety inspectors. They check your blueprints to make sure the walls, wiring, plumbing, and setbacks are safe and legal.",
    keywords: "building permit inspection inspector blueprints well septic",
    Icon: HardHat,
  },
  {
    term: "WSSC Water",
    body: "The local water and sewer utility. Before you build a backyard cottage, they check if the underground water pipe coming from the street is wide enough to handle a second kitchen, bathroom, and fire sprinklers.",
    keywords: "water sewer pipe meter utility",
    Icon: Droplets,
  },
  {
    term: "NFPA 13D Fire Sprinklers",
    body: "Indoor ceiling water sprinklers (like in hotels, but smaller for houses). Montgomery County requires them inside every new detached backyard cottage or garage conversion to keep people safe.",
    keywords: "sprinkler fire safety",
    Icon: ShowerHead,
  },
  {
    term: "65% AMI Affordable Fee Waiver",
    body: "AMI means 'Area Median Income.' If you promise to rent your backyard cottage at a lower, affordable rate for 10 years to someone making 65% or less of the local median income, the county waives your $615 DHCA fee and DPS building permit fees ($0).",
    keywords: "affordable rent income fee waiver discount",
    Icon: BadgePercent,
  },
  {
    term: "Municipal Carve-Outs (Rockville, Gaithersburg, Takoma Park)",
    body: "Even though these cities sit inside Montgomery County, Rockville and Gaithersburg write their own completely separate zoning laws. Takoma Park uses county zoning rules, but handles its own rental licenses.",
    keywords: "city jurisdiction municipality",
    Icon: Landmark,
  },
  {
    term: "OCR (Optical Character Recognition)",
    body: "Software that reads text out of flat photos or old scanned government PDFs. Thousands of old county zoning rulings are trapped as unsearchable pictures—which is why local GPU compute is needed to unlock them.",
    keywords: "scan scanned pdf marker surya gpu variance",
    Icon: ScanText,
  },
];

const STEPS = [
  { title: "Yard Sign & DHCA License", detail: "Get the $615 license and keep the notice sign up for 30 days.", time: "30 days" },
  { title: "WSSC Pipe Check & DPS Blueprints", detail: "The water company checks your pipe; county inspectors review your plans.", time: "6–10 weeks" },
  { title: "Build & Final Inspection", detail: "Build it, pass the inspections, then get your rental license.", time: "Months" },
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
            <p className="text-[13px] font-medium text-pass">Simple Guide</p>
            <h2 className="mt-2 max-w-[22ch] text-[clamp(1.6rem,3.4vw,2.4rem)] font-semibold leading-[1.1] tracking-[-0.025em]">
              No confusing legal words.
            </h2>
            <p className="mt-3 max-w-[56ch] text-[17px] leading-relaxed text-ink-2">
              Here is what every term on this website actually means in plain English.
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
    const next = v > 0.92 ? 3 : v > 0.45 ? 2 : v > 0.02 ? 1 : 0;
    setReached((r) => (r === next ? r : next));
  });

  return (
    <section ref={ref} aria-labelledby="timeline-h" className="rounded-2xl border border-hairline bg-card p-6 sm:p-8">
      <h2 id="timeline-h" className="text-[clamp(1.3rem,2.4vw,1.75rem)] font-semibold tracking-[-0.02em]">
        The 3 big steps, in order
      </h2>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-2">
        You can&apos;t skip ahead. The county checks each step before it lets you start the next one.
      </p>

      <div className="relative mt-8">
        {/* Horizontal track (md+) */}
        <div aria-hidden className="absolute left-[16.66%] right-[16.66%] top-5 hidden h-[3px] rounded-full bg-hairline md:block">
          <motion.div className="h-full origin-left rounded-full bg-pass" style={{ scaleX: progress }} />
        </div>
        {/* Vertical track (mobile) */}
        <div aria-hidden className="absolute bottom-6 left-5 top-5 w-[3px] rounded-full bg-hairline md:hidden">
          <motion.div className="w-full origin-top rounded-full bg-pass" style={{ scaleY: progress, height: "100%" }} />
        </div>

        <ol className="relative grid gap-8 md:grid-cols-3 md:gap-6">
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
          Got it — Take Me to the Diagnostic Tool
          <ArrowRight className="size-4" aria-hidden />
        </motion.button>
      </div>
    </section>
  );
}
