"use client";

import { motion } from "framer-motion";
import { HelpCircle } from "lucide-react";
import { EASE_OUT } from "@/lib/motion";
import type { GenericAnalysisResponse, RuleStatus, Verdict } from "@/lib/types";
import { AuditBar } from "./ResultsReport";

const VERDICT_TONE: Record<Verdict, { color: string; note: string }> = {
  "LIKELY ALLOWED": { color: "#059669", note: "Meets the compiled rules as entered" },
  "CONDITIONAL / NEEDS VARIANCE": { color: "#D97706", note: "Needs zoning relief for the flagged items" },
  RESTRICTED: { color: "#E11D48", note: "Cannot be approved as described" },
  "INSUFFICIENT INFO": { color: "#475569", note: "More project detail is needed" },
};

const STATUS_STYLE: Record<RuleStatus, string> = {
  PASS: "bg-pass/10 text-[#047857] ring-pass/25",
  WARNING: "bg-warn/10 text-[#B45309] ring-warn/30",
  BLOCKER: "bg-block/10 text-[#BE123C] ring-block/25",
};

/** Results for jurisdictions on the generic engine: verdict, rule audit, filing sequence, questions. */
export function GenericResults({ report }: { report: GenericAnalysisResponse }) {
  const tone = VERDICT_TONE[report.verdict];
  const counts = report.rows.reduce((a, r) => ({ ...a, [r.status]: a[r.status] + 1 }), { PASS: 0, WARNING: 0, BLOCKER: 0 } as Record<RuleStatus, number>);

  return (
    <div className="grid gap-5 [&>*]:min-w-0">
      <AuditBar audit={report.audit} />

      <motion.article
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.34, ease: EASE_OUT }}
        className="overflow-hidden rounded-2xl border border-hairline bg-card"
      >
        <div className="h-1.5" style={{ backgroundColor: tone.color }} />
        <div className="p-5 sm:p-7">
          <p className="text-[13px] text-muted">
            {tone.note} · {report.jurisdictionName}
          </p>
          <h2 className="mt-1 text-[clamp(1.75rem,4vw,2.6rem)] font-semibold leading-[1.05] tracking-[-0.025em]" style={{ color: tone.color }}>
            {report.verdict}
          </h2>
          <p className="mt-4 max-w-[72ch] text-[15.5px] leading-relaxed text-ink">{report.summary}</p>
          <p className="mt-3 font-mono text-[12px] text-muted tabular">
            {counts.PASS} pass · {counts.WARNING} warning · {counts.BLOCKER} blocker · {report.rulesetVersion} · {report.ordinanceCode.split(",")[0]}
          </p>
        </div>
      </motion.article>

      <section className="rounded-2xl border border-hairline bg-card" aria-labelledby="generic-rules-h">
        <h3 id="generic-rules-h" className="border-b border-hairline px-5 py-3.5 text-[15px] font-semibold">
          Rule audit
        </h3>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-hairline text-[11.5px] uppercase tracking-[0.04em] text-muted">
                <th scope="col" className="px-5 py-2.5 font-medium">Rule</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Calculated</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Code limit</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Citation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {report.rows.map((r) => (
                <tr key={r.ruleId} className="align-top">
                  <td className="px-5 py-3">
                    <span className="font-mono text-[11.5px] text-muted">{r.ruleId}</span>
                    <p className="font-medium text-ink">{r.rule}</p>
                    {r.note ? <p className="mt-1 text-[12px] leading-snug text-ink-2">{r.note}</p> : null}
                  </td>
                  <td className="px-3 py-3 font-mono text-[12.5px] tabular text-ink">{r.calculated}</td>
                  <td className="px-3 py-3 font-mono text-[12.5px] tabular text-ink-2">{r.limit}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex h-6 items-center whitespace-nowrap rounded-md px-2 text-[11.5px] font-semibold ring-1 ${STATUS_STYLE[r.status]}`}>
                      {r.status}
                      {r.status === "BLOCKER" ? (r.curable ? " · relief" : " · hard") : ""}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono text-[11.5px] leading-snug text-ink-2">{r.citation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <section className="rounded-2xl border border-hairline bg-card" aria-labelledby="generic-seq-h">
          <h3 id="generic-seq-h" className="border-b border-hairline px-5 py-3.5 text-[15px] font-semibold">
            Filing sequence
          </h3>
          <ol className="divide-y divide-hairline">
            {report.audit.sequence.map((s) => (
              <li key={s.order} className="grid grid-cols-[28px_1fr] gap-3 px-5 py-3.5">
                <span className="grid size-6 place-items-center rounded-full border border-ink font-mono text-[11.5px] font-semibold">{s.order}</span>
                <div>
                  <p className="text-[13.5px] font-medium text-ink">{s.action}</p>
                  <p className="mt-0.5 text-[12.5px] text-ink-2">
                    {s.agency} · fee {s.fee} · wait {s.wait}
                  </p>
                  <p className="mt-0.5 font-mono text-[11.5px] text-muted">{s.citation}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-hairline bg-card" aria-labelledby="generic-q-h">
          <h3 id="generic-q-h" className="flex items-center gap-2 border-b border-hairline px-5 py-3.5 text-[15px] font-semibold">
            <HelpCircle className="size-4 text-muted" aria-hidden /> Ask the Zoning Administrator
          </h3>
          <ul className="grid gap-2.5 px-5 py-4 text-[13.5px] leading-relaxed text-ink-2">
            {report.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          {report.unverified.length ? (
            <div className="border-t border-hairline px-5 py-4">
              <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-muted">Not verified against the primary text</p>
              <ul className="mt-2 grid gap-1.5 text-[12.5px] leading-snug text-ink-2">
                {report.unverified.map((u) => (
                  <li key={u.path}>
                    <span className="font-mono text-[11.5px]">{u.path}</span>: {u.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      <p className="text-[12.5px] leading-relaxed text-muted">{report.disclaimer}</p>
    </div>
  );
}
