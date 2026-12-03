import { liveFeed } from "@/lib/livefeed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET -> every real check Proof Guard has made (counts since the start, the latest 40 verdicts). */
export function GET() {
  return Response.json(liveFeed(), { headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });
}
