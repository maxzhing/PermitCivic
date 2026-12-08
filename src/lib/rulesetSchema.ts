/**
 * The ruleset schema as JSON Schema (draft 2020-12 subset), plus a small validator for that
 * subset. It is used three ways: at build time every bundled ruleset is checked (a bad file fails
 * `npm run build`), the schema is served at /schemas/ruleset.schema.json, and the in-browser
 * validator on the home page checks a pasted ruleset against it. Keep it in step with
 * src/types/ruleset.ts.
 */

export type JsonSchema = {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean" | "null" | Array<"object" | "array" | "string" | "number" | "integer" | "boolean" | "null">;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  enum?: readonly (string | number | boolean | null)[];
  minimum?: number;
  maximum?: number;
  pattern?: string;
  minLength?: number;
  $id?: string;
  $schema?: string;
  title?: string;
};

const ISO_DATE = "^\\d{4}-\\d{2}-\\d{2}$";
const STRUCTURE = { type: "string", enum: ["DETACHED", "ATTACHED", "GARAGE_CONVERSION"] } as const satisfies JsonSchema;
const PERMISSION = { type: "string", enum: ["BY_RIGHT", "SPECIAL_EXCEPTION", "NOT_PERMITTED"] } as const satisfies JsonSchema;
const text: JsonSchema = { type: "string", minLength: 1 };
const CONDITION_LIST: JsonSchema = {
  type: "array",
  minItems: 1,
  items: {
    type: "string",
    enum: ["ALWAYS", "ZONING_RELIEF", "RENTAL", "DETACHED", "ATTACHED", "ROW_HOUSE", "NOT_OWNER_OCCUPIED", "ACCESSORY_APARTMENT", "SECOND_PRINCIPAL_UNIT"],
  },
};
const nonNeg: JsonSchema = { type: "number", minimum: 0 };
const pct: JsonSchema = { type: "number", minimum: 0, maximum: 100 };

const ZONE: JsonSchema = {
  type: "object",
  required: ["label", "minLotSqFt", "maxLotCoveragePct", "sideSetbackFt", "rearSetbackFt", "maxHeightFt", "citation"],
  additionalProperties: false,
  properties: {
    label: text,
    minLotSqFt: nonNeg,
    maxLotCoveragePct: pct,
    rowHouseCoveragePct: pct,
    sideSetbackFt: nonNeg,
    rearSetbackFt: nonNeg,
    maxHeightFt: { type: "number", minimum: 1 },
    maxStories: { type: "integer", minimum: 1 },
    minPrincipalGfaSqFt: nonNeg,
    minPrincipalGfaCitation: text,
    permission: {
      type: "object",
      required: ["inDwelling", "accessoryBuilding", "citation"],
      additionalProperties: false,
      properties: {
        inDwelling: PERMISSION,
        accessoryBuilding: PERMISSION,
        accessoryBuildingByRightIfBuiltBefore: { type: "string", pattern: ISO_DATE },
        secondUnitIsPrincipal: { type: "boolean" },
        citation: text,
        note: { type: "string" },
      },
    },
    citation: text,
    note: { type: "string" },
  },
};

export const RULESET_JSON_SCHEMA: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "/schemas/ruleset.schema.json",
  title: "Open Zoning Compiler ruleset",
  description: "One jurisdiction's accessory dwelling unit rules, stamped with the ordinance they were compiled from.",
  type: "object",
  required: [
    "schemaVersion",
    "jurisdictionId",
    "jurisdictionName",
    "state",
    "rulesetVersion",
    "ordinance",
    "verification",
    "structureTypes",
    "zones",
    "floorAreaRules",
    "accessoryBuilding",
    "fireSuppression",
    "parking",
    "licensingAndSequence",
    "affordabilityWaiver",
    "municipalCarveOuts",
    "disclaimer",
  ],
  additionalProperties: false,
  properties: {
    $schema: { type: "string" },
    schemaVersion: { type: "string", pattern: "^1\\.\\d+\\.\\d+$" },
    jurisdictionId: { type: "string", pattern: "^[a-z]{2}-[a-z0-9-]+$", description: "<state>-<place>, lowercase, e.g. md-montgomery-county" },
    jurisdictionName: text,
    state: { type: "string", pattern: "^[A-Z]{2}$" },
    rulesetVersion: text,
    ordinance: {
      type: "object",
      required: ["code", "enactedDate", "effectiveDate", "lastReviewed", "sourceUrls"],
      additionalProperties: false,
      properties: {
        code: text,
        enactedDate: { type: "string", pattern: ISO_DATE },
        effectiveDate: { type: "string", pattern: ISO_DATE },
        lastReviewed: { type: "string", pattern: ISO_DATE },
        sourceUrls: { type: "array", minItems: 1, items: { type: "string", pattern: "^https://" } },
      },
    },
    verification: {
      type: "object",
      required: ["status", "notes", "unverified"],
      additionalProperties: false,
      properties: {
        status: { type: "string", enum: ["VERIFIED_PRIMARY", "MAINTAINER_CONFIRMED", "UNVERIFIED"] },
        notes: { type: "array", items: text },
        unverified: {
          type: "array",
          items: { type: "object", required: ["path", "reason"], additionalProperties: false, properties: { path: text, reason: text } },
        },
      },
    },
    structureTypes: {
      type: "object",
      additionalProperties: false,
      properties: { DETACHED: text, ATTACHED: text, GARAGE_CONVERSION: text },
    },
    zones: { type: "object", additionalProperties: ZONE },
    floorAreaRules: {
      type: "object",
      required: ["maxPctOfPrimary", "hardCapSqFt", "basis", "appliesTo", "citation"],
      additionalProperties: false,
      properties: {
        maxPctOfPrimary: { type: "number", minimum: 1, maximum: 100 },
        hardCapSqFt: { type: ["number", "null"], minimum: 0 },
        legacyCapRemoved: { type: "boolean" },
        basis: { type: "string", enum: ["PRIMARY_DWELLING", "WHOLE_HOUSE"] },
        appliesTo: { type: "array", minItems: 1, items: STRUCTURE },
        citation: text,
      },
    },
    accessoryBuilding: {
      type: ["object", "null"],
      required: ["maxFootprintSqFt", "maxFootprintPctOfRequiredRearYard", "maxStories", "permanentAccess", "citation"],
      additionalProperties: false,
      properties: {
        maxFootprintSqFt: { type: ["number", "null"], minimum: 0 },
        maxFootprintPctOfRequiredRearYard: { type: ["number", "null"], minimum: 0, maximum: 100 },
        maxStories: { type: ["integer", "null"], minimum: 1 },
        permanentAccess: {
          type: ["object", "null"],
          required: ["options", "otherwise", "citation"],
          additionalProperties: false,
          properties: {
            options: {
              type: "array",
              minItems: 1,
              items: { type: "object", required: ["id", "label"], additionalProperties: false, properties: { id: text, label: text } },
            },
            otherwise: PERMISSION,
            citation: text,
          },
        },
        citation: text,
      },
    },
    fireSuppression: {
      type: ["object", "null"],
      required: ["triggerStructures", "estimatedCostRange", "citation"],
      additionalProperties: false,
      properties: {
        triggerStructures: { type: "array", items: STRUCTURE },
        estimatedCostRange: { type: "array", minItems: 2, maxItems: 2, items: nonNeg },
        citation: text,
      },
    },
    parking: {
      type: "object",
      required: ["aduSpacesRequired", "transitExemptRadiusMiles", "transitLabel", "citation"],
      additionalProperties: false,
      properties: {
        aduSpacesRequired: { type: "integer", minimum: 0 },
        transitExemptRadiusMiles: { type: ["number", "null"], minimum: 0 },
        transitLabel: text,
        citation: text,
      },
    },
    licensingAndSequence: {
      type: "object",
      required: ["steps", "ownerOccupancyRequired", "ownerOccupancyCitation", "maxAdusPerOwner"],
      additionalProperties: false,
      properties: {
        steps: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["order", "agency", "action", "when", "citation"],
            additionalProperties: false,
            properties: {
              order: { type: "integer", minimum: 1 },
              agency: text,
              action: text,
              waitDays: { type: "integer", minimum: 0 },
              waitDaysMax: { type: "integer", minimum: 0 },
              feeUsd: nonNeg,
              when: { type: "string", enum: ["ALWAYS", "ZONING_RELIEF", "RENTAL"] },
              citation: text,
              agencyShort: text,
              document: text,
              note: { type: "string" },
            },
          },
        },
        ownerOccupancyRequired: { type: "boolean" },
        ownerOccupancyWaivable: { type: "boolean" },
        ownerOccupancyCitation: text,
        maxAdusPerOwner: { type: ["integer", "null"], minimum: 1 },
        maxAdusPerOwnerCitation: text,
      },
    },
    affordabilityWaiver: {
      type: ["object", "null"],
      required: ["maxAmiPct", "termYears", "waivedFees", "citation"],
      additionalProperties: false,
      properties: {
        maxAmiPct: { type: "number", minimum: 1, maximum: 200 },
        termYears: { type: "integer", minimum: 1 },
        waivedFees: { type: "array", items: text },
        citation: text,
      },
    },
    municipalCarveOuts: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "scope", "note"],
        additionalProperties: false,
        properties: { name: text, scope: { type: "string", enum: ["full", "licensing_only"] }, note: text },
      },
    },
    disclaimer: text,
    shortLabel: text,
    reliefBody: text,
    presets: {
      type: "array",
      items: {
        type: "object",
        required: [
          "label",
          "zone",
          "aduType",
          "houseForm",
          "aduSqFt",
          "houseSqFt",
          "lotSqFt",
          "lotWidthFt",
          "accessoryStories",
          "accessoryHeightFt",
          "access",
          "ownerOccupied",
          "accessoryBuildingExisting",
          "willRent",
        ],
        additionalProperties: false,
        properties: {
          label: text,
          zone: text,
          aduType: STRUCTURE,
          houseForm: { type: "string", enum: ["DETACHED", "SEMI_DETACHED", "ROW"] },
          aduSqFt: nonNeg,
          houseSqFt: nonNeg,
          lotSqFt: nonNeg,
          lotWidthFt: nonNeg,
          accessoryStories: { type: "integer", minimum: 1, maximum: 2 },
          accessoryHeightFt: nonNeg,
          access: text,
          ownerOccupied: { type: "boolean" },
          accessoryBuildingExisting: { type: "boolean" },
          willRent: { type: "boolean" },
        },
      },
    },
    traps: {
      type: "array",
      items: {
        type: "object",
        required: ["title", "explanation", "citation", "costImpact", "when"],
        additionalProperties: false,
        properties: { title: text, explanation: text, citation: text, costImpact: text, when: CONDITION_LIST },
      },
    },
    questions: {
      type: "array",
      items: { type: "object", required: ["text", "when"], additionalProperties: false, properties: { text: text, when: CONDITION_LIST } },
    },
    confidenceModel: {
      type: "object",
      required: ["base", "min", "max", "adjustments", "overrides"],
      additionalProperties: false,
      properties: {
        base: { type: "number", minimum: 0, maximum: 100 },
        min: { type: "number", minimum: 0, maximum: 100 },
        max: { type: "number", minimum: 0, maximum: 100 },
        adjustments: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "points", "reason"],
            additionalProperties: false,
            properties: {
              id: { type: "string", enum: ["SITE_GEOMETRY", "ADU_SIZE", "LOT_WIDTH", "PRIMARY_SOURCE", "UNVERIFIED_STEPS", "BUILDING_CODE_NOT_COMPILED"] },
              points: { type: "number", minimum: -50, maximum: 50 },
              reason: text,
            },
          },
        },
        overrides: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "score", "reason"],
            additionalProperties: false,
            properties: { id: { type: "string", enum: ["STATUTORY_BAR"] }, score: { type: "number", minimum: 0, maximum: 100 }, reason: text },
          },
        },
      },
    },
    softCosts: {
      type: "object",
      required: ["designRevisionAvoidedUsd", "note", "designRuleIds"],
      additionalProperties: false,
      properties: {
        designRevisionAvoidedUsd: {
          type: "object",
          required: ["low", "high"],
          additionalProperties: false,
          properties: { low: nonNeg, high: nonNeg },
        },
        note: text,
        designRuleIds: { type: "array", items: text },
      },
    },
    extensions: { type: "object" },
  },
};

export interface SchemaIssue {
  path: string;
  message: string;
}

const typeOf = (v: unknown): string =>
  v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v;

/** Validates `value` against the subset of JSON Schema used above. Returns every issue found. */
export function validateAgainstSchema(value: unknown, schema: JsonSchema = RULESET_JSON_SCHEMA, path = "$"): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const actual = typeOf(value);

  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = allowed.some((t) => t === actual || (t === "number" && actual === "integer"));
    if (!ok) return [{ path, message: `expected ${allowed.join(" or ")}, got ${actual}` }];
  }
  if (schema.enum && !schema.enum.includes(value as string | number | boolean | null)) {
    issues.push({ path, message: `must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}` });
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) issues.push({ path, message: `must be ≥ ${schema.minimum}` });
    if (schema.maximum !== undefined && value > schema.maximum) issues.push({ path, message: `must be ≤ ${schema.maximum}` });
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) issues.push({ path, message: "must not be empty" });
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) issues.push({ path, message: `must match ${schema.pattern}` });
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) issues.push({ path, message: `needs at least ${schema.minItems} item(s)` });
    if (schema.maxItems !== undefined && value.length > schema.maxItems) issues.push({ path, message: `allows at most ${schema.maxItems} item(s)` });
    if (schema.items) value.forEach((item, i) => issues.push(...validateAgainstSchema(item, schema.items!, `${path}[${i}]`)));
  }
  if (actual === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!(key in obj)) issues.push({ path, message: `missing required "${key}"` });
    for (const [key, v] of Object.entries(obj)) {
      const sub = schema.properties?.[key];
      if (sub) issues.push(...validateAgainstSchema(v, sub, `${path}.${key}`));
      else if (schema.additionalProperties === false) issues.push({ path: `${path}.${key}`, message: "is not a schema field" });
      else if (typeof schema.additionalProperties === "object") issues.push(...validateAgainstSchema(v, schema.additionalProperties, `${path}.${key}`));
    }
  }
  return issues;
}
