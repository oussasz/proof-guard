import { db } from "@/lib/store";
import { botName } from "@/lib/telegram";
import { publicView, runCheck, sendTest } from "@/lib/watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const lastManual = new Map<string, number>();

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const w = db.get(id);
  if (!w) return Response.json({ error: "This watch has ended." }, { status: 404 });
  const bot = await botName();
  return Response.json({ watch: publicView(w), telegram: bot ? `https://t.me/${bot}?start=${w.id}` : null });
}

/** POST { action: "check" | "test" | "stop" } */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const action = String((await req.json().catch(() => null))?.action ?? "");
  if (!db.get(id)) return Response.json({ error: "This watch has ended." }, { status: 404 });
  if (action === "stop") {
    db.remove(id);
    return Response.json({ ok: true });
  }
  if (action === "check" || action === "test") {
    const last = lastManual.get(id + action) ?? 0;
    if (Date.now() - last < 30_000) return Response.json({ error: "Just did that. Try again in a few seconds." }, { status: 429 });
    lastManual.set(id + action, Date.now());
    if (action === "check") await runCheck(id, { verifyDelayMs: 10_000, signal: req.signal });
    else await sendTest(id);
    const w = db.get(id);
    return Response.json({ watch: w ? publicView(w) : null });
  }
  return Response.json({ error: "Unknown action." }, { status: 400 });
}
