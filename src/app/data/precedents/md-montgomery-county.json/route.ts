import { PRECEDENT_FILE } from "@/lib/precedents";

// Board of Appeals ruling records, served as a static file.
export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(PRECEDENT_FILE, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
