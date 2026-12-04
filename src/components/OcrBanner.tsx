"use client";

import { motion } from "framer-motion";
import { Cpu } from "lucide-react";

/** Shown when the selected PDF is a flat scan with fewer than 100 selectable characters. */
export function OcrBanner({ charCount, pageCount }: { charCount: number; pageCount: number }) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden"
    >
      <div role="alert" className="mb-4 flex gap-4 rounded-2xl border border-warn/35 bg-[#FFFBEB] px-5 py-4 sm:px-6">
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-ink text-[#FCD34D]">
          <Cpu className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 text-[13.5px] leading-relaxed text-ink-2">
          <p className="text-[14.5px] font-semibold text-ink">This filing is a flat scan: local OCR is required</p>
          <p className="mt-1">
            The PDF has <span className="font-mono font-semibold text-ink tabular">{charCount}</span> selectable characters
            across <span className="font-mono tabular">{pageCount}</span> pages, below the 100-character threshold. Its text is an
            image, so neither the rule engine nor Gemini can read it. The verdict below uses your project parameters only.
          </p>
          <p className="mt-1">
            Indexing county variance archives means running layout-aware OCR (Marker or Surya) over thousands of scanned pages.
            That needs a high-VRAM GPU workstation with about 64 GB of RAM, which serverless hosting cannot provide.
          </p>
        </div>
      </div>
    </motion.div>
  );
}
