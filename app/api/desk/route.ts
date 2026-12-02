import { allow } from "@/lib/limit";
import Anthropic from "@anthropic-ai/sdk";
import { runDesk } from "@/lib/desk";
import type { DeskEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST { question } -> a stream of JSON lines: what each bot is doing, then the report. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = String(body?.question ?? "").trim().slice(0, 600);
  if (!question) return Response.json({ error: "Ask about a Solana token or wallet." }, { status: 400 });
  const limited = allow(req, "claude", 12, 400);
  if (limited) return Response.json({ error: limited }, { status: 429 });

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: DeskEvent) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {
          // the page went away
        }
      };
      try {
        const report = await runDesk(question, send, req.signal);
        send({ type: "report", report });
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
  if (err instanceof Anthropic.RateLimitError) return "Too many questions at once. Try again in a minute.";
  if (err instanceof Anthropic.APIError) return `Claude API error ${err.status ?? ""}. Try again.`;
  if (err instanceof Error && err.name === "AbortError") return "Stopped.";
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
