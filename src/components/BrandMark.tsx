/** A lot outline with a cleared ADU footprint: the product in one glyph. */
export function BrandMark({ className = "size-7" }: { className?: string }) {
  return (
    <span className={`grid place-items-center rounded-[7px] bg-ink text-white ${className}`} aria-hidden>
      <svg viewBox="0 0 20 20" className="size-[70%]" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="2.5" y="2.5" width="15" height="15" rx="1" strokeDasharray="2 1.6" opacity="0.7" />
        <rect x="5" y="5" width="6" height="5" rx="0.5" />
        <path d="M11.5 12.8l1.6 1.6 3-3.2" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
