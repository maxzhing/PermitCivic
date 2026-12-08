"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Download, X } from "lucide-react";
import { EASE_DRAWER } from "@/lib/motion";


// Matches JSON keys, strings, numbers, literals and punctuation, in source order.
const TOKEN_RE = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],])/g;

function highlight(json: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of json.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(json.slice(last, idx));
    const [whole, str, colon, num, lit, punct] = m;
    if (str !== undefined) {
      if (colon) {
        out.push(
          <span key={key++} className="text-[#0f172a] font-medium">
            {str}
          </span>,
          colon,
        );
      } else {
        out.push(
          <span key={key++} className="text-[#047857]">
            {str}
          </span>,
        );
      }
    } else if (num !== undefined) {
      out.push(<span key={key++} className="text-[#b45309]">{num}</span>);
    } else if (lit !== undefined) {
      out.push(<span key={key++} className="text-[#be123c]">{lit}</span>);
    } else if (punct !== undefined) {
      out.push(<span key={key++} className="text-[#94a3b8]">{punct}</span>);
    } else {
      out.push(whole);
    }
    last = idx + whole.length;
  }
  if (last < json.length) out.push(json.slice(last));
  return out;
}

export function DatasetDrawer({ open, onClose, url }: { open: boolean; onClose: () => void; url: string }) {
  const DATASET_URL = url;
  const fileName = url.split("/").pop() ?? url;
  const [json, setJson] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    setJson(null);
    setLoadError(false);
    fetch(DATASET_URL)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => !cancelled && setJson(t))
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [DATASET_URL]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open, onClose]);

  const highlighted = useMemo(() => (json ? highlight(json) : null), [json]);
  const lineCount = useMemo(() => (json ? json.split("\n").length : 0), [json]);

  const copy = async () => {
    if (!json) return;
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Clipboard blocked: the Download button still works. */
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="dataset-title">
          <motion.div
            className="absolute inset-0 bg-ink/25"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={onClose}
          />
          <motion.aside
            className="absolute inset-y-0 right-0 flex w-full max-w-[640px] flex-col border-l border-hairline bg-card shadow-[-24px_0_60px_-30px_rgba(15,23,42,0.35)]"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.32, ease: EASE_DRAWER }}
          >
            <div className="flex items-start gap-3 border-b border-hairline px-5 py-4">
              <div className="min-w-0">
                <h2 id="dataset-title" className="text-[15px] font-semibold">
                  {fileName}
                </h2>
                <p className="mt-0.5 text-[13px] text-muted">
                  The full ruleset the engine reads. Every verdict traces back to a line here.
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                className="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-canvas hover:text-ink"
                aria-label="Close dataset"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 border-b border-hairline px-5 py-2.5">
              <span className="font-mono text-[11.5px] text-muted tabular">{json ? `${lineCount} lines` : "Loading"}</span>
              <button
                type="button"
                onClick={copy}
                disabled={!json}
                className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2.5 text-[12.5px] font-medium hover:border-ink/40 disabled:opacity-50"
              >
                {copied ? <Check className="size-3.5 text-pass" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                <span aria-live="polite">{copied ? "Copied!" : "Copy"}</span>
              </button>
              <a
                href={DATASET_URL}
                download={fileName}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ink px-2.5 text-[12.5px] font-medium text-white hover:bg-ink-2"
              >
                <Download className="size-3.5" aria-hidden />
                Download JSON
              </a>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-[#fbfbfa]">
              {loadError ? (
                <p className="p-5 text-sm text-muted">
                  The dataset did not load. Open <a className="underline" href={DATASET_URL}>{DATASET_URL}</a> directly.
                </p>
              ) : (
                <pre className="px-5 py-4 font-mono text-[12px] leading-[1.65] text-ink-2">
                  <code>{highlighted ?? "…"}</code>
                </pre>
              )}
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
