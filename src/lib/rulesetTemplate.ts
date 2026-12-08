import type { Ruleset } from "@/types/ruleset";

/**
 * A minimal ruleset that passes the schema, for people adding a jurisdiction. Every value is a
 * placeholder to replace from the code; src/lib/rulesets.ts validates this template at build time
 * so the copy offered in the schema drawer always passes the validator.
 */
export const RULESET_TEMPLATE: Ruleset = {
  $schema: "/schemas/ruleset.schema.json",
  schemaVersion: "1.0.0",
  jurisdictionId: "xx-your-city",
  jurisdictionName: "Your City, State",
  state: "XX",
  rulesetVersion: "2026.01.01-r1",
  ordinance: {
    code: "Zoning ordinance name and amendment that sets the ADU rules",
    enactedDate: "2026-01-01",
    effectiveDate: "2026-01-01",
    lastReviewed: "2026-01-01",
    sourceUrls: ["https://example.gov/zoning-code"],
  },
  verification: {
    status: "UNVERIFIED",
    notes: ["Say where each value was read and what the unofficial text may differ on."],
    unverified: [{ path: "zones.R-1.maxLotCoveragePct", reason: "Taken from a guide; not yet read in the code." }],
  },
  structureTypes: { DETACHED: "Detached ADU", ATTACHED: "Attached or interior ADU" },
  zones: {
    "R-1": {
      label: "R-1 Single-family residential",
      minLotSqFt: 5000,
      maxLotCoveragePct: 40,
      sideSetbackFt: 5,
      rearSetbackFt: 5,
      maxHeightFt: 20,
      citation: "Code § x.x.x (lot, coverage, setbacks, height)",
    },
  },
  floorAreaRules: {
    maxPctOfPrimary: 50,
    hardCapSqFt: 1000,
    basis: "PRIMARY_DWELLING",
    appliesTo: ["DETACHED", "ATTACHED"],
    citation: "Code § x.x.x",
  },
  accessoryBuilding: null,
  fireSuppression: null,
  parking: {
    aduSpacesRequired: 0,
    transitExemptRadiusMiles: 0.5,
    transitLabel: "Any rail station",
    citation: "Code § x.x.x",
  },
  licensingAndSequence: {
    steps: [{ order: 1, agency: "Building department", action: "Apply for the building permit", when: "ALWAYS", citation: "Code § x.x.x" }],
    ownerOccupancyRequired: false,
    ownerOccupancyCitation: "Code § x.x.x",
    maxAdusPerOwner: null,
  },
  affordabilityWaiver: null,
  municipalCarveOuts: [],
  disclaimer: "Pre-filing screen compiled from the code named above; not a zoning determination.",
};
