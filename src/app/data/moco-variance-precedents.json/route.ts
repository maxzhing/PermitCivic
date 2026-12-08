import { PRECEDENT_FILE } from "@/lib/precedents";

// Kept for existing links: the Board ruling records (same content as /data/precedents/md-montgomery-county.json).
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
