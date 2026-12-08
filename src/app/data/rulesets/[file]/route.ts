import { JURISDICTION_IDS, RULESETS } from "@/lib/rulesets";

// Every registered ruleset, served as a static file at /data/rulesets/<jurisdictionId>.json.
// A new entry in src/data/rulesets/index.ts gets its URL with no route file of its own.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return JURISDICTION_IDS.map((id) => ({ file: `${id}.json` }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const ruleset = RULESETS[file.replace(/\.json$/, "")];
  if (!ruleset) return new Response("Not found", { status: 404 });
  return new Response(JSON.stringify(ruleset, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
