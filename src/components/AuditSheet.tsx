"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Printer } from "lucide-react";
import type { AuditData } from "@/lib/audit";
import { PRESS } from "@/lib/motion";

const PRINT_ROOT_ID = "audit-print-root";

function stamp(iso: string): string {
  const d = new Date(iso);
  const when = d.toLocaleString("en-US", { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  return `${when} (${iso})`;
}

/**
 * "Export Cited Permit Audit": prints the Pre-Filing Zoning & Sequence Audit Sheet. The sheet is
 * mounted into its own root under <body> while results are on screen; the print stylesheet in
 * globals.css hides every other child of <body>, so navigation, footer and the interactive report
 * never reach paper, and a plain Ctrl+P prints the same sheet.
 */
export function ExportAuditButton({ audit }: { audit: AuditData }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let el = document.getElementById(PRINT_ROOT_ID);
    if (!el) {
      el = document.createElement("div");
      el.id = PRINT_ROOT_ID;
      document.body.appendChild(el);
    }
    setRoot(el);
    return () => {
      el?.remove();
    };
  }, []);

  return (
    <>
      <motion.button
        type="button"
        onClick={() => window.print()}
        {...PRESS}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-ink-2"
      >
        <Printer className="size-4" aria-hidden />
        Export Cited Permit Audit
      </motion.button>
      {root ? createPortal(<AuditSheet data={audit} />, root) : null}
    </>
  );
}

const STATUS_CLS: Record<string, string> = {
  PASS: "audit-pass",
  WARNING: "audit-warn",
  BLOCKER: "audit-block",
};

export function AuditSheet({ data }: { data: AuditData }) {
  const flagged = data.rows.filter((r) => r.status !== "PASS").length;
  return (
    <article className="audit-sheet" aria-label="Pre-Filing Zoning and Sequence Audit Sheet">
      <header className="audit-head">
        <div>
          <p className="audit-kicker">PermitClear · Open Zoning Compiler</p>
          <h1>Pre-Filing Zoning &amp; Sequence Audit Sheet</h1>
          <p className="audit-sub">{data.jurisdictionName}</p>
        </div>
        <dl className="audit-meta">
          <dt>Generated</dt>
          <dd>{stamp(data.generatedAt)}</dd>
          <dt>Ruleset</dt>
          <dd>
            {data.jurisdictionId} v{data.rulesetVersion}
          </dd>
          <dt>Ordinance</dt>
          <dd>{data.ordinance}</dd>
          <dt>Effective / reviewed</dt>
          <dd>
            {data.effectiveDate} / {data.lastReviewed}
          </dd>
          <dt>Ruleset file</dt>
          <dd>{data.rulesetUrl}</dd>
        </dl>
      </header>

      <section className="audit-verdict">
        <p className="audit-label">Verdict</p>
        <p className="audit-verdict-text">{data.verdict}</p>
        <p>{data.summary}</p>
        <p className="audit-small">
          <strong>Confidence {data.confidence.score}%</strong> ({data.confidence.reason}) This measures how complete and verifiable the
          inputs and rules are, not the odds of approval.
        </p>
        <p className="audit-small">
          <strong>Timeline.</strong> {data.timeline}
        </p>
        <p className="audit-small">
          {data.rows.length} rule{data.rows.length === 1 ? "" : "s"} evaluated · {flagged} flagged (WARNING or BLOCKER)
        </p>
      </section>

      <section>
        <h2>Inputs</h2>
        <dl className="audit-inputs">
          {data.inputs.map((i) => (
            <div key={i.label}>
              <dt>{i.label}</dt>
              <dd>{i.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2>Rule audit</h2>
        <table className="audit-table">
          <thead>
            <tr>
              <th scope="col">Rule</th>
              <th scope="col">Calculated value</th>
              <th scope="col">Code limit</th>
              <th scope="col">Status</th>
              <th scope="col">Citation</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={`${r.ruleId}-${i}`}>
                <td>
                  <span className="audit-mono">{r.ruleId}</span> {r.rule}
                </td>
                <td>{r.calculated}</td>
                <td>{r.limit}</td>
                <td>
                  <span className={`audit-status ${STATUS_CLS[r.status] ?? ""}`}>{r.status}</span>
                </td>
                <td className="audit-cite">{r.citation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Agency sequence</h2>
        <table className="audit-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Agency</th>
              <th scope="col">Action</th>
              <th scope="col">Wait period</th>
              <th scope="col">Fee</th>
              <th scope="col">Citation</th>
            </tr>
          </thead>
          <tbody>
            {data.sequence.map((s) => (
              <tr key={s.order}>
                <td className="audit-mono">{s.order}</td>
                <td>{s.agency}</td>
                <td>{s.action}</td>
                <td>{s.wait || "—"}</td>
                <td>{s.fee}</td>
                <td className="audit-cite">{s.citation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Matching Board rulings for flagged rules</h2>
        {data.precedents.length ? (
          <ol className="audit-precedents">
            {data.precedents.map((p) => (
              <li key={p.caseNumber}>
                <p className="audit-case">
                  <span className="audit-mono">{p.caseNumber}</span> · {p.outcome}
                  {p.decisionDate ? ` · ${p.decisionDate}` : ""} · {p.zone ?? "zone not stated"}
                  {p.sameZone ? " (same zone)" : ""} · relates to <span className="audit-mono">{p.ruleId}</span>
                </p>
                <p>{p.summary}</p>
                <blockquote>{p.holding}</blockquote>
                <p className="audit-small">
                  {p.provenance}
                  {p.sourceUrl ? ` · ${p.sourceUrl}` : ""}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="audit-small">
            {flagged
              ? "No ruling in the compiled archive for this jurisdiction matches the flagged rules."
              : "No rule was flagged, so no rulings are attached."}
          </p>
        )}
      </section>

      {data.unverified.length ? (
        <section>
          <h2>Ruleset values not verified against the primary text</h2>
          <ul className="audit-small audit-list">
            {data.unverified.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className="audit-disclaimer">
        <p>
          <strong>Disclaimer.</strong> {data.disclaimer} This sheet is a deterministic pre-filing screen computed from the ruleset
          named above. It is not legal advice, a zoning determination or a permit. Machine-extracted rulings have not been checked
          by a person; the linked opinion is the authority.
        </p>
      </footer>
    </article>
  );
}
