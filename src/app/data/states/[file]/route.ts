import { STATE_IDS, STATE_LAWS } from "@/lib/stateLaws";

// Every state law file, served at /data/states/<xx>.json.
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return STATE_IDS.map((id) => ({ file: `${id}.json` }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const law = STATE_LAWS[file.replace(/\.json$/, "")];
  if (!law) return new Response("Not found", { status: 404 });
  return new Response(JSON.stringify(law, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
