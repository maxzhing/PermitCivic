import { RULESET_JSON_SCHEMA } from "@/lib/rulesetSchema";

// The ruleset JSON Schema, served as a static file.
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(RULESET_JSON_SCHEMA, null, 2), {
    headers: {
      "Content-Type": "application/schema+json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
