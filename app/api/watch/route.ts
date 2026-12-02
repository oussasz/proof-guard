import { allow } from "@/lib/limit";
import { botName } from "@/lib/telegram";
import { createWatch, publicView } from "@/lib/watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { address } -> start watching a token or wallet. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const address = String(body?.address ?? "").trim();
  const limited = allow(req, "watch", 10);
  if (limited) return Response.json({ error: limited }, { status: 429 });
  try {
    const w = await createWatch(address);
    const bot = await botName();
    return Response.json({ watch: publicView(w), telegram: bot ? `https://t.me/${bot}?start=${w.id}` : null });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't start watching." }, { status: 400 });
  }
}
