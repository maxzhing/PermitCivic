"use client";

import { useId, useRef } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { EASE_OUT, PRESS } from "@/lib/motion";

/** Form controls shared by the jurisdiction workbenches. */

export const inputCls =
  "h-10 w-full rounded-lg border border-hairline bg-white px-3 text-[14px] text-ink outline-none transition-colors placeholder:text-muted hover:border-[#CBD5E1] focus:border-ink focus-visible:outline-none";

export function StepHeading({ n, id, title }: { n: number; id: string; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-6 place-items-center rounded-full border border-ink font-mono text-[11.5px] font-semibold">{n}</span>
      <h3 id={id} className="text-[15px] font-semibold">
        {title}
      </h3>
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  className = "",
  children,
}: {
  label: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const Tag = htmlFor ? "label" : "div";
  return (
    <div className={className}>
      <Tag {...(htmlFor ? { htmlFor } : {})} className="mb-1.5 block text-[12.5px] font-medium text-ink-2">
        {label}
      </Tag>
      {children}
    </div>
  );
}

export function NumberInput({
  id,
  value,
  onChange,
  unit,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  unit: string;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value.replace(/[^\d,.]/g, ""))}
        className={`${inputCls} pr-14 font-mono tabular`}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[12px] text-muted">{unit}</span>
    </div>
  );
}

export function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
  mono = false,
  grid = false,
  gridCols = 7,
  ariaLabel,
}: {
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  mono?: boolean;
  /** Equal-width cells: 4 per row on phones, `gridCols` per row from sm up. */
  grid?: boolean;
  gridCols?: 4 | 7;
  ariaLabel?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <LayoutGroup id={name}>
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className={`gap-1 rounded-lg border border-hairline bg-canvas/70 p-1 ${
          grid ? `grid grid-cols-4 ${gridCols === 7 ? "sm:grid-cols-7" : ""}` : "flex flex-wrap"
        }`}
      >
        {options.map((o, i) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`relative isolate min-h-8 flex-1 whitespace-nowrap rounded-md px-2 text-[12.5px] font-medium transition-colors duration-150 ${
                mono ? "font-mono" : ""
              } ${active ? "text-ink" : "text-muted hover:text-ink"}`}
            >
              {active ? (
                <motion.span
                  layoutId="segmentedThumb"
                  aria-hidden
                  className="absolute inset-0 -z-10 rounded-md bg-white shadow-[0_0_0_1px_#E2E8F0,0_1px_2px_rgba(15,23,42,0.06)]"
                  transition={{ type: "spring", stiffness: 450, damping: 35 }}
                />
              ) : null}
              {o.label}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  badge,
  badgeTone = "save",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  /** Fee or cost impact shown while the toggle is on. */
  badge?: string;
  badgeTone?: "save" | "cost";
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2.5">
        <motion.button
          type="button"
          role="switch"
          id={id}
          aria-checked={checked}
          onClick={() => onChange(!checked)}
          whileTap={PRESS.whileTap}
          initial={false}
          animate={{ backgroundColor: checked ? "#059669" : "#CBD5E1" }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className="relative flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ink"
        >
          <motion.span
            aria-hidden
            className="block size-4 rounded-full bg-white shadow-[0_1px_2px_rgba(15,23,42,0.25)]"
            initial={false}
            animate={{ x: checked ? 16 : 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
          />
        </motion.button>
        <label htmlFor={id} className="cursor-pointer text-[13px] leading-snug text-ink-2">
          {label}
        </label>
      </div>
      <AnimatePresence initial={false}>
        {checked && badge ? (
          <motion.span
            key="badge"
            role="status"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className={`ml-[46px] w-fit origin-left rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular ${
              badgeTone === "save" ? "bg-pass/10 text-[#047857]" : "bg-warn/10 text-[#B45309]"
            }`}
          >
            {badge}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
