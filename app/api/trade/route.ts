import { allow } from "@/lib/limit";
import Anthropic from "@anthropic-ai/sdk";
import { policyFrom } from "@/lib/policy";
import { runTrader, type TradeEvent } from "@/lib/trader";
import { logVerdict } from "@/lib/guardlog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST { instruction, policy } -> a stream of JSON lines: the trading bot's steps and Proof Guard's verdict. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const instruction = String(body?.instruction ?? "").trim().slice(0, 800);
  if (!instruction) return Response.json({ error: "Say what to trade." }, { status: 400 });
  const limited = allow(req, "claude", 12, 400);
  if (limited) return Response.json({ error: limited }, { status: 429 });
  const policy = policyFrom(body?.policy);

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: TradeEvent) => {
        if (e.type === "verdict") logVerdict(e.verdict, "page");
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {}
      };
      try {
        await runTrader(instruction, send, { guarded: true, policy, signal: req.signal });
      } catch (err) {
        send({ type: "error", text: explain(err) });
      } finally {
        try {
          controller.close();
        } catch {}
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}

function explain(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "The Claude API key is missing or wrong (ANTHROPIC_API_KEY).";
  if (err instanceof Anthropic.RateLimitError) return "Too many requests at once. Try again in a minute.";
  if (err instanceof Anthropic.APIError) return `Claude API error ${err.status ?? ""}. Try again.`;
  if (err instanceof Error && err.name === "AbortError") return "Stopped.";
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
