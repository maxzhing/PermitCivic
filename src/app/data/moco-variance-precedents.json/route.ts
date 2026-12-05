import { PRECEDENTS_FILE } from "@/lib/precedents";

// The precedents sample, served as a static file at /data/moco-variance-precedents.json.
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(PRECEDENTS_FILE, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
