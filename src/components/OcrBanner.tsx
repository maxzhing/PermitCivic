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
          <p className="text-[14.5px] font-semibold text-ink">This PDF is a scanned image</p>
          <p className="mt-1">
            It has <span className="font-mono font-semibold text-ink tabular">{charCount}</span> selectable characters across{" "}
            <span className="font-mono tabular">{pageCount}</span> pages, so there is no text for the site to read. The result below uses
            your project numbers only.
          </p>
          <p className="mt-1">
            Scans are read offline with OCR. The bundled Board of Appeals rulings were read with Tesseract on an ordinary computer; see
            README_OCR.md.
          </p>
        </div>
      </div>
    </motion.div>
  );
}
