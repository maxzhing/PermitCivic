import type { RuleStatus, Verdict } from "./types";

/**
 * The Pre-Filing Zoning & Sequence Audit Sheet: one shape for every jurisdiction, so the print
 * layout does not care which engine produced it. Built on the server (src/lib/auditServer.ts) and
 * sent with the analysis response, so the client never loads the rulesets or the precedent file.
 */

export interface AuditRuleRow {
  ruleId: string;
  rule: string;
  calculated: string;
  limit: string;
  status: RuleStatus;
  citation: string;
}

export interface AuditStep {
  order: number;
  agency: string;
  action: string;
  /** "30 days (notice period)", "6–10 weeks (typical review)", or "" when no figure is compiled. */
  wait: string;
  fee: string;
  citation: string;
}

export interface AuditPrecedent {
  caseNumber: string;
  outcome: string;
  decisionDate: string | null;
  zone: string | null;
  /** The flagged rule this ruling speaks to. */
  ruleId: string;
  sameZone: boolean;
  summary: string;
  holding: string;
  sourceUrl: string | null;
  provenance: string;
}

export interface AuditData {
  jurisdictionId: string;
  jurisdictionName: string;
  rulesetVersion: string;
  ordinance: string;
  effectiveDate: string;
  lastReviewed: string;
  /** URL of the ruleset JSON the audit was computed from. */
  rulesetUrl: string;
  generatedAt: string;
  verdict: Verdict;
  summary: string;
  /** Confidence score and how it was reached (completeness of inputs and rules, not odds of approval). */
  confidence: { score: number; reason: string } | null;
  timeline: string;
  inputs: { label: string; value: string }[];
  rows: AuditRuleRow[];
  sequence: AuditStep[];
  precedents: AuditPrecedent[];
  /** Values in the ruleset not verified against the primary text, as path: reason. */
  unverified: string[];
  disclaimer: string;
}
