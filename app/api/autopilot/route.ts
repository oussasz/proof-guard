import { publicView } from "@/lib/autopilot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET -> the Autopilot portfolio, its rounds and every decision with Proof Guard's verdict. */
export function GET() {
  return Response.json(publicView(), { headers: { "cache-control": "no-store" } });
}
