import { RULES } from "@/lib/rules";

// The open dataset, served as a static file at /data/moco-adu-rules.json.
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(RULES, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
