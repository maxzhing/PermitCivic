import { RULES } from "./rules";
import type { ZoneId } from "./types";

const DPS_GUIDE =
  "https://www.montgomerycountymd.gov/department-permitting-services/all-permits/residential-permits/guidelines-accessory-dwelling-units-adu";
const DHCA_SHEET = "https://assets.montgomerycountymd.gov/files/Class_3_ADU_Info.pdf";
const ORDINANCE = "https://assets.montgomerycountymd.gov/files/2026-09/Ordinance%2020-36%20(ZTA%2026-06).pdf";
const BILL_MEMO = "https://assets.montgomerycountymd.gov/files/2026-11/Memorandum-Veto_of_Bill_41-26-Landlord-Tenant-Relations.pdf";
const ZTA_22_09 = "https://assets.montgomerycountymd.gov/files/council/resources/files/zta/2022/ZTA%2022-09.pdf";
export const DC_ZONING = "https://dcoz.dc.gov/page/zoning-regulations-2016-unofficial-version";

/** The county's standards sheet for a zone. R-40 and RE-2C have none, so they get no link. */
const ZONE_SHEET: Partial<Record<ZoneId, string>> = Object.fromEntries(
  (["R-60", "R-90", "R-200", "RE-1", "RE-2"] as const).map((z) => [
    z,
    RULES.verification.sources.find((s) => s.label.endsWith(`the ${z} zone`))?.url,
  ]),
);

const BY_RULE: Record<string, string> = {
  "FA-01": ORDINANCE,
  "USE-01": ORDINANCE,
  "FP-01": ZTA_22_09,
  "SB-02": DPS_GUIDE,
  "FIRE-01": DPS_GUIDE,
  "DRAIN-01": DPS_GUIDE,
  "PARK-01": DPS_GUIDE,
  "UTIL-01": DPS_GUIDE,
  "WELL-SEPTIC-01": DPS_GUIDE,
  "LIC-01": DHCA_SHEET,
  "OWN-01": DHCA_SHEET,
  "OWN-02": BILL_MEMO,
  "FEE-01": BILL_MEMO,
};

/** The page or PDF where a Montgomery County rule can be read, if there is a public one. */
export function mocoRuleSource(ruleId: string, zone: ZoneId): string | undefined {
  if (ruleId === "SB-01" || ruleId === "HT-01" || ruleId === "COV-01" || ruleId === "LOT-01") return ZONE_SHEET[zone];
  return BY_RULE[ruleId];
}
