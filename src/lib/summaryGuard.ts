import type { Verdict } from "./types";

/**
 * The rule engine screens the numbers a homeowner typed in. That is not a compliance review, an
 * approval or a permit, so a model-written summary may not say it is. Each pattern below is a way a
 * summary can overstate a screen; one match and the whole AI answer is discarded for the engine's.
 * Over-matching only costs the AI wording, never accuracy, so the patterns lean broad.
 */
const OVERCLAIM_PATTERNS: readonly RegExp[] = [
  // "complies", "compliant", "in compliance": a finding only the county's review can make.
  /\bcompl(?:ies|ied|iant)\b/i,
  /\bin (?:full )?compliance\b/i,
  // "is approved", "will be allowed", "are permitted"; "is likely allowed" stays legal.
  /\b(?:is|are|was|were|be|been|being)\s+(?:fully\s+|already\s+|definitely\s+|certainly\s+|clearly\s+)?(?:approved|allowed|permitted|legal|buildable|guaranteed|cleared)\b/i,
  /\bwill\s+(?:pass|get\s+(?:a|the|your)\s+(?:permit|license|approval))\b/i,
  /\bguarantee(?:s|d)?\b/i,
  /\b(?:meets|satisfies|passes)\s+(?:all|every)\b/i,
  /\b(?:you|homeowners?|the\s+owner)\s+(?:can|may|will\s+be\s+able\s+to|are\s+(?:able|allowed|free|cleared)\s+to)\s+(?:build|go\s+ahead|start\s+(?:building|construction)|break\s+ground)\b/i,
  /\bgood to go\b/i,
  /\b(?:cleared|ready) to build\b/i,
  /\bno\s+(?:issues|problems|obstacles|concerns)\b/i,
];

/**
 * Under a stricter verdict a blocker is failing, so "meets the county's zoning standards" (or "the
 * numbers meet the rules") is false even when the rest of the summary lists the blockers. Obligations
 * and negatives ("must meet", "to meet", "does not meet") are fine.
 */
const MEETS_STANDARDS =
  /(?<!\b(?:must|to|should|not|never)\s|n't\s)\b(?:meets?|satisf(?:y|ies)|pass(?:es)?|fits?|conforms?\s+to)\b[^.;:]{0,60}?\b(?:zoning|standards|rules|requirements|code)\b/i;

/** Words that show a "likely allowed" summary still says it is a screen of the numbers entered. */
const CAVEAT = /\bnumbers (?:you )?entered\b|\bon the numbers\b|\bsurvey\b|\bsite plan\b|\bscreen\b|\bdesign (?:will )?confirms?\b/i;

/** Appended when an otherwise sound "likely allowed" summary leaves the caveat out. */
export const SCREEN_CAVEAT = "That is based on the numbers you entered; a survey and a design confirm it.";

/** The first overclaiming phrase in `text`, or null when there is none. */
export function findOverclaim(text: string): string | null {
  for (const pattern of OVERCLAIM_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  return null;
}

export type SummaryCheck = { ok: true; text: string } | { ok: false; reason: string };

/**
 * Decide whether a model-written summary may replace the engine's. Rejects overclaims, and a
 * "likely allowed" or "meets the standards" under a stricter verdict; adds the screen caveat to a
 * "likely allowed" summary that dropped it.
 */
export function checkAiSummary(text: string, verdict: Verdict): SummaryCheck {
  const overclaim = findOverclaim(text);
  if (overclaim) return { ok: false, reason: `it said "${overclaim}"` };
  if (verdict !== "LIKELY ALLOWED" && /\blikely allowed\b/i.test(text)) {
    return { ok: false, reason: `it said "likely allowed" when the verdict is ${verdict}` };
  }
  if (verdict !== "LIKELY ALLOWED") {
    const meets = MEETS_STANDARDS.exec(text);
    if (meets) return { ok: false, reason: `it said "${meets[0]}" when the verdict is ${verdict}` };
  }
  if (verdict === "LIKELY ALLOWED" && !CAVEAT.test(text)) {
    return { ok: true, text: `${text.replace(/\s+$/, "")} ${SCREEN_CAVEAT}` };
  }
  return { ok: true, text };
}
