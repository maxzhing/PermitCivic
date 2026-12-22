"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { EASE_OUT } from "@/lib/motion";
import { searchPlaces, type PlaceOption } from "@/lib/places";

const GROUPS = [
  { kind: "LOCAL", heading: "Full lot check", hint: "size, setbacks, height, coverage, permits" },
  { kind: "STATE", heading: "State law check", hint: "what your city cannot refuse" },
] as const;

export function startLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Where is the lot?": a searchable list of every place, found by its own name or by a town in it. */
export function PlacePicker({
  places,
  value,
  onSelect,
  onPreview,
}: {
  places: readonly PlaceOption[];
  value: string;
  onSelect: (id: string) => void;
  /** Called when an option is pointed at, so its rules can start loading. */
  onPreview?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const ids = useId();
  const current = places.find((p) => p.id === value);

  // Ordered as shown: local places first, then states; best match first inside each group.
  const groups = useMemo(() => {
    const found = searchPlaces(places, query);
    return GROUPS.map((g) => ({ ...g, items: found.filter((m) => m.place.kind === g.kind) })).filter((g) => g.items.length);
  }, [places, query]);
  const flat = groups.flatMap((g) => g.items);
  const at = Math.min(cursor, Math.max(flat.length - 1, 0));

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  useEffect(() => {
    if (open) document.getElementById(`${ids}-o${at}`)?.scrollIntoView({ block: "nearest" });
  }, [open, at, ids]);

  const show = () => {
    if (open) return;
    setQuery("");
    setCursor(Math.max(0, searchPlaces(places, "").findIndex((m) => m.place.id === value)));
    setOpen(true);
  };
  const choose = (id: string) => {
    setOpen(false);
    setQuery("");
    input.current?.blur();
    onSelect(id);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const n = flat.length;
      if (n) setCursor((at + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
    } else if (e.key === "Enter" && open && flat[at]) {
      e.preventDefault();
      choose(flat[at]!.place.id);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab") setOpen(false);
  };

  let index = -1;
  return (
    <div ref={root} className="relative min-w-0 flex-1" data-testid="place-picker">
      <label htmlFor={`${ids}-in`} className="mb-1.5 block text-[13px] font-semibold text-ink">
        Where is the lot?
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          ref={input}
          id={`${ids}-in`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${ids}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && flat.length ? `${ids}-o${at}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={open ? query : (current?.label ?? "")}
          placeholder={open ? "Type a city, county or state" : ""}
          onFocus={show}
          onClick={show}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="h-12 w-full rounded-xl border border-[#CBD5E1] bg-white pl-10 pr-10 text-[15px] font-medium text-ink outline-none transition-[border-color,box-shadow] placeholder:font-normal placeholder:text-muted hover:border-ink/40 focus:border-ink focus:shadow-[0_0_0_3px_rgba(15,23,42,0.08)] focus-visible:outline-none"
        />
        <ChevronsUpDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      </div>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain rounded-xl border border-hairline bg-card p-1.5 shadow-[0_24px_48px_-20px_rgba(15,23,42,0.35)]"
          >
            <div id={`${ids}-list`} role="listbox" aria-label="Places">
              {groups.map((g) => (
                <div key={g.kind} role="group" aria-labelledby={`${ids}-${g.kind}`}>
                  <p id={`${ids}-${g.kind}`} className="px-2.5 pb-1 pt-2.5 text-[12px] text-muted">
                    <span className="font-semibold text-ink-2">{g.heading}</span>: {g.hint}
                  </p>
                  {g.items.map(({ place, via }) => {
                    index += 1;
                    const i = index;
                    const on = place.id === value;
                    return (
                      <div
                        key={place.id}
                        id={`${ids}-o${i}`}
                        role="option"
                        aria-selected={on}
                        data-jurisdiction={place.id}
                        onPointerMove={() => {
                          if (i !== at) setCursor(i);
                          onPreview?.(place.id);
                        }}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => choose(place.id)}
                        className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[14px] ${i === at ? "bg-canvas text-ink" : "text-ink-2"}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="font-medium text-ink">{place.label}</span>
                          {via ? <span className="text-muted"> covers {via}</span> : null}
                        </span>
                        {place.startsOn ? <span className="shrink-0 text-[12px] text-muted">starts {startLabel(place.startsOn)}</span> : null}
                        {on ? <Check className="size-4 shrink-0 text-pass" strokeWidth={2.5} aria-hidden /> : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            {flat.length === 0 ? (
              <p className="px-3 py-4 text-[13.5px] leading-relaxed text-ink-2" role="status">
                No check for “{query.trim()}” yet. Try the state&apos;s name, or{" "}
                <a className="font-medium text-ink underline underline-offset-2" href={`mailto:civicpermit@gmail.com?subject=${encodeURIComponent(`Please add ${query.trim()}`)}`}>
                  ask for it by email
                </a>
                .
              </p>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
