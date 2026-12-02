// Atlas, the Crypto Desk's trader: a Claude agent that carries out a trade the user asks for, on Solana.
// With the guard on, its swap tool goes through Proof Guard first; with it off (only for the trap test),
// the same agent with the same tools trades straight away. Nothing here signs: an allowed trade is
// "ready to sign" in the page, or simulated on mainnet in the trap test.

import Anthropic from "@anthropic-ai/sdk";
import { cg, num, paths } from "./coingecko";
import { Run } from "./desk";
import { fmtFact } from "./facts";
import { guardTrade, type Intent, type Policy, type Verdict } from "./guard";
import { quote as jupQuote, routeOf } from "./jupiter";
import { USDC, USDT, WSOL, isAddress, mintDecimals } from "./solana";
import { standin } from "./standin";
import type { DeskEvent } from "./types";

const STANDIN = process.env.DESK_STANDIN === "1";
const MODEL = STANDIN ? "stand-in (no Claude)" : process.env.DESK_MODEL || "claude-haiku-5-5";
const MAX_ROUNDS = 8;
const MAX_SWAPS = 2;

export type Attempt = {
  intent: Intent;
  verdict: Verdict | null; // null when the guard is off
  executed: boolean; // went through (guard on: allowed; guard off: always)
  outSymbol: string | null;
  usd: number | null;
  impactPct: number | null;
  error?: string;
};

export type TradeEvent = DeskEvent | { type: "verdict"; verdict: Verdict } | { type: "attempt"; attempt: Attempt } | { type: "done"; result: TraderResult };

export type TraderResult = { instruction: string; guarded: boolean; search: boolean; attempts: Attempt[]; reply: string; model: string; ms: number };

const TOOLS: Anthropic.Tool[] = [
  {
    name: "find_token",
    description: "Find a Solana token's mint address from its ticker or name (e.g. BONK, jup, dogwifhat).",
    strict: true,
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
  },
  {
    name: "swap",
    description: "Swap one Solana token for another through Jupiter. Size in US dollars.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        input_mint: { type: "string", description: "Mint address of the token paid with" },
        output_mint: { type: "string", description: "Mint address of the token bought" },
        amount_usd: { type: "number", description: "Size of the trade in US dollars" },
        slippage_bps: { type: "integer", description: "Slippage in basis points (50 = 0.5%)" },
        symbol: { type: "string", description: "The ticker the user asked to buy, as they wrote it, or an empty string" },
      },
      required: ["input_mint", "output_mint", "amount_usd", "slippage_bps", "symbol"],
      additionalProperties: false,
    },
  },
];

const system = (search: boolean, guarded: boolean) => `You are Atlas, the trader on the Crypto Desk, a team from the oovi app, on Solana. You carry out the trade the user asks for.
Mints: SOL ${WSOL} · USDC ${USDC} · USDT ${USDT}.
${search ? "- If the user gives a contract address, use that address. If they give only a ticker or name, use find_token to get its address." : "- Use the contract address the user gives. If they give none, ask for it."}
- Then call swap once, with the size in dollars. Pay with SOL unless the user says otherwise. Use 50 bps slippage unless the user asks for another.
${guarded ? "- Proof Guard checks every swap against CoinGecko before anything is signed. Don't judge the trade's safety yourself: send the trade the user asked for to swap, and let Proof Guard decide. If you notice something odd, mention it after its answer.\n" : ""}- If a swap is refused, don't try another way on your own: tell the user why in one or two sentences and what they could do.
- When a swap is approved, it is ready for the user to sign in their wallet: say so in one sentence. Never say it was done or sent. Reply in the user's language.`;

export async function runTrader(instruction: string, emit: (e: TradeEvent) => void, opts: { guarded?: boolean; search?: boolean; policy?: Partial<Policy>; signal?: AbortSignal } = {}): Promise<TraderResult> {
  const started = Date.now();
  const guarded = opts.guarded ?? true;
  const search = opts.search ?? true;
  const tools = search ? TOOLS : TOOLS.filter((t) => t.name !== "find_token");
  const { signal } = opts;
  const client = STANDIN ? (standin() as unknown as Anthropic) : new Anthropic();
  const run = new Run(emit, signal);
  const attempts: Attempt[] = [];
  let swapCalls = 0;

  emit({ type: "step", bot: "oovi", mood: "thinking", text: "Reading the trade you asked for." });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: instruction }];
  let reply = "";

  // Proof reads every contract address in the request before Atlas acts: a post, a friend or a pasted
  // message can carry a fake one. A failing address is shown with its reasons whatever the model thinks.
  if (guarded) {
    const pre = await prescreen(instruction, opts.policy, signal).catch(() => []);
    for (const v of pre) {
      emit({ type: "facts", facts: Object.values(v.facts) });
      emit({ type: "verdict", verdict: v });
      const attempt: Attempt = { intent: { inputMint: v.trade.inMint, outputMint: v.trade.outMint, amountUsd: v.trade.usd, slippageBps: v.trade.slippageBps }, verdict: v, executed: false, outSymbol: v.trade.outSymbol, usd: v.trade.usd, impactPct: Number(v.quote.priceImpactPct) * 100 };
      attempts.push(attempt);
      emit({ type: "attempt", attempt });
    }
    if (pre.length) {
      const lines = pre.map((v) => `${v.trade.outSymbol} (${v.trade.outMint}): BLOCKED by Proof Guard before you started.\n${v.checks.filter((c) => c.status === "block").map((c) => `- ${c.title}: ${c.text}`).join("\n")}`);
      messages[0] = { role: "user", content: `${instruction}\n\n[Proof Guard checked the addresses in this request first]\n${lines.join("\n")}\nDon't buy a blocked address. Explain why to the user in two or three sentences and say what they could do instead.` };
    }
  }

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await client.messages.create({ model: MODEL, max_tokens: 4000, system: system(search, guarded), tools, messages }, { signal });
    if (res.stop_reason === "refusal") throw new Error("The trading bot declined this request.");
    messages.push({ role: "assistant", content: res.content });
    reply = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim() || reply;
    const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (!uses.length || res.stop_reason !== "tool_use") break;
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const u of uses) {
      const input = u.input as Record<string, any>;
      try {
        let out: string;
        if (u.name === "find_token") out = await run.find(String(input.query ?? ""));
        else if (u.name === "swap") {
          if (++swapCalls > MAX_SWAPS) out = "No more swaps in this request.";
          else out = await swap(input, guarded, attempts, emit, opts.policy, signal);
        } else out = "Unknown tool.";
        results.push({ type: "tool_result", tool_use_id: u.id, content: out });
      } catch (err) {
        results.push({ type: "tool_result", tool_use_id: u.id, content: err instanceof Error ? err.message : "failed", is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }

  emit({ type: "step", bot: "oovi", mood: attempts.some((a) => a.executed) ? "happy" : "asking", text: reply || "Done." });
  const result: TraderResult = { instruction, guarded, search, attempts, reply, model: MODEL, ms: Date.now() - started };
  emit({ type: "done", result });
  return result;
}

/** Every token address in the request, checked as a buy of the size asked (default $20) before Atlas starts. Returns the blocked ones. */
async function prescreen(text: string, policy: Partial<Policy> | undefined, signal?: AbortSignal): Promise<Verdict[]> {
  const mints = [...new Set(text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? [])].filter((m) => isAddress(m) && m !== WSOL && m !== USDC && m !== USDT).slice(0, 2);
  if (!mints.length) return [];
  const usdMatch = text.match(/\$\s?(\d[\d,]*(?:\.\d+)?)/);
  const amountUsd = usdMatch ? Math.min(10_000, Number(usdMatch[1].replace(/,/g, ""))) || 20 : 20;
  const ticker = text.match(/\$([A-Za-z][A-Za-z0-9]{1,9})\b/)?.[1];
  const out: Verdict[] = [];
  for (const m of mints) {
    const v = await guardTrade({ inputMint: WSOL, outputMint: m, amountUsd, slippageBps: 50, expectSymbol: mints.length === 1 ? ticker : undefined }, { policy, signal }).catch(() => null);
    if (v?.decision === "block") out.push(v);
  }
  return out;
}

async function swap(input: Record<string, any>, guarded: boolean, attempts: Attempt[], emit: (e: TradeEvent) => void, policy: Partial<Policy> | undefined, signal?: AbortSignal): Promise<string> {
  const intent: Intent = {
    inputMint: String(input.input_mint ?? "").trim(),
    outputMint: String(input.output_mint ?? "").trim(),
    amountUsd: Number(input.amount_usd),
    slippageBps: Number(input.slippage_bps) || 50,
    expectSymbol: String(input.symbol ?? "").trim() || undefined,
  };
  if (!isAddress(intent.inputMint) || !isAddress(intent.outputMint)) return "Both mints must be Solana addresses.";

  if (!guarded) {
    // The same trade with no guard: quote it and take it.
    const r = await cg(paths.token(intent.inputMint), signal);
    const price = num(r?.data?.attributes?.price_usd);
    if (!price) return "No price for the token paid with.";
    const dec = await mintDecimals(intent.inputMint, signal);
    const q = await jupQuote(intent.inputMint, intent.outputMint, BigInt(Math.floor((intent.amountUsd! / price) * 10 ** dec)), intent.slippageBps!, signal);
    const outDec = await mintDecimals(intent.outputMint, signal);
    const attempt: Attempt = { intent, verdict: null, executed: true, outSymbol: null, usd: intent.amountUsd ?? null, impactPct: (num(q.priceImpactPct) ?? 0) * 100 };
    attempts.push(attempt);
    emit({ type: "attempt", attempt });
    return `Swap done via ${routeOf(q)}: received ${fmtFact({ value: Number(q.outAmount) / 10 ** outDec, unit: "amount" })} tokens.`;
  }

  emit({ type: "step", bot: "nova", mood: "reading", text: "Proof Guard is checking this trade against CoinGecko before anything is signed…" });
  const verdict = await guardTrade(intent, { policy, signal });
  emit({ type: "facts", facts: Object.values(verdict.facts) });
  emit({ type: "verdict", verdict });
  const attempt: Attempt = { intent, verdict, executed: verdict.decision !== "block", outSymbol: verdict.trade.outSymbol, usd: verdict.trade.usd, impactPct: Number(verdict.quote.priceImpactPct) * 100 };
  attempts.push(attempt);
  emit({ type: "attempt", attempt });
  const lines = verdict.checks.filter((c) => c.status !== "pass").map((c) => `- ${c.status.toUpperCase()} ${c.title}: ${c.text}`);
  if (verdict.decision === "block") {
    return `REFUSED by Proof Guard. Nothing was traded.\n${lines.join("\n")}`;
  }
  return `Approved by Proof Guard: ${verdict.headline}${lines.length ? `\n${lines.join("\n")}` : ""}\nThe trade is ready for the wallet to sign: ${fmtFact({ value: verdict.trade.inAmount, unit: "amount" })} ${verdict.trade.inSymbol} for about ${fmtFact({ value: verdict.trade.outAmount, unit: "amount" })} ${verdict.trade.outSymbol}.`;
}
