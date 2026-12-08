import { RULESETS } from "@/lib/rulesets";

// The Montgomery County ruleset, served as a static file.
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(RULESETS["md-montgomery-county"], null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
