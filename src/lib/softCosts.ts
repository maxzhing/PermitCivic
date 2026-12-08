import type { FeeLine, SoftCostSummary } from "./types";

// Shared by the results card and the Markdown export, so both say exactly the same thing.

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const fee = (l: FeeLine) => `${l.approximate ? "~" : ""}${usd(l.usd ?? 0)} ${l.agency}`;

/** "~$2,165", "~$350", or null when the city sets the fees. */
export function feeTotal(s: SoftCostSummary): string | null {
  const f = s.filingFees;
  return f.totalUsd === null ? null : `${f.approximate ? "~" : ""}${usd(f.totalUsd)}`;
}

/** "$615 DHCA + ~$1,200 DPS + ~$350 WSSC", "WSSC only" when everything else is waived. */
export function feeBreakdown(s: SoftCostSummary): string {
  const f = s.filingFees;
  if (f.totalUsd === null) return f.lines[0]?.label ?? "Set by the city";
  const payable = f.lines.filter((l) => !l.waived && l.usd !== null);
  const unknown = [...new Set(f.lines.filter((l) => l.usd === null).map((l) => l.unknownText ?? `${l.label} (city fee)`))];
  const waived = f.lines.filter((l) => l.waived);
  if (waived.length && payable.length === 1) {
    return [`${fee(payable[0]!)} only`, ...unknown].join(" + ");
  }
  return [...payable.map(fee), ...unknown].join(" + ");
}

/** "$615 DHCA, ~$1,200 DPS waived" or "". */
export function feeWaived(s: SoftCostSummary): string {
  const waived = s.filingFees.lines.filter((l) => l.waived);
  return waived.length ? `${waived.map(fee).join(", ")} waived` : "";
}

/** "$8,000–$18,000", "$0", or null when city code decides. */
export function hardwareRange(s: SoftCostSummary): string | null {
  const h = s.hardware;
  if (h.lowUsd === null || h.highUsd === null) return null;
  return h.lowUsd === h.highUsd ? usd(h.lowUsd) : `${usd(h.lowUsd)}–${usd(h.highUsd)}`;
}

export function savingsRange(s: SoftCostSummary): string | null {
  return s.savings ? `${usd(s.savings.lowUsd)}–${usd(s.savings.highUsd)}` : null;
}

export function softCostsToMarkdown(s: SoftCostSummary): string[] {
  const total = feeTotal(s);
  const waived = feeWaived(s);
  return [
    "## Upfront regulatory and soft costs",
    `- **${s.filingFees.title ?? "County and utility filing fees"}:** ${total ? `${total} (${feeBreakdown(s)})` : feeBreakdown(s)}${waived ? `; ${waived}` : ""}. ${s.filingFees.note}`,
    `- **Code-mandated hardware:** ${hardwareRange(s) ? `${hardwareRange(s)}: ${s.hardware.label}` : s.hardware.label}. ${s.hardware.note}`,
    ...(s.savings ? [`- **Estimated pre-construction savings:** ${savingsRange(s)} in architectural revision fees avoided (estimate). ${s.savings.note}`] : []),
    "",
  ];
}
