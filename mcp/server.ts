// Proof Guard as an MCP server: any AI agent (Claude, Cursor, ElizaOS, Solana Agent Kit…) can check a
// trade before it signs, and get a swap transaction only for a trade that passed.
// It runs on your machine with your own CoinGecko key (or CoinGecko's public onchain API without one).
//
//   claude mcp add proof-guard -- npx tsx --env-file=/path/to/token-desk/.env.local /path/to/token-desk/mcp/server.ts
//
// Tools:
//   guard_trade  check a swap: decision, every check, and the CoinGecko facts behind each one
//   guarded_swap the same check, then the unsigned Jupiter transaction for your wallet, only if it passes
//   check_token  a token's risk level and flags, worked out by code from CoinGecko data

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { LEVEL_TEXT, quickCard } from "../lib/card";
import { fmtFact } from "../lib/facts";
import { guardTrade, type Verdict } from "../lib/guard";
import { isAddress } from "../lib/solana";
import { guardedBuild } from "../lib/swapflow";

const server = new McpServer({ name: "proof-guard", version: "0.2.0" });

const tradeShape = {
  input_mint: z.string().describe("Mint of the token paid with (SOL: So11111111111111111111111111111111111111112)"),
  output_mint: z.string().describe("Mint of the token received"),
  amount_usd: z.number().optional().describe("Size in US dollars (or give amount)"),
  amount: z.number().optional().describe("Size in input tokens (or give amount_usd)"),
  slippage_bps: z.number().int().optional().describe("Slippage in basis points, default 50"),
  symbol: z.string().optional().describe("The ticker the user asked for, if they named one: a different token at this address is blocked"),
  max_trade_usd: z.number().optional().describe("Owner's limit for one trade, default 1000"),
};

type TradeArgs = { input_mint: string; output_mint: string; amount_usd?: number; amount?: number; slippage_bps?: number; symbol?: string; max_trade_usd?: number };

const check = (a: TradeArgs) =>
  guardTrade(
    { inputMint: a.input_mint, outputMint: a.output_mint, amountUsd: a.amount_usd, amount: a.amount, slippageBps: a.slippage_bps ?? 50, expectSymbol: a.symbol || undefined },
    { policy: a.max_trade_usd ? { maxTradeUsd: Math.min(10_000, Math.max(1, a.max_trade_usd)) } : {} },
  );

/** The verdict as text an agent can read and repeat: every check with the facts it rests on and their source. */
function describe(v: Verdict): string {
  const lines = [`${v.decision.toUpperCase()}: ${v.headline}`];
  for (const c of v.checks) {
    lines.push(`- ${c.status.toUpperCase()} ${c.title}: ${c.text}`);
    for (const id of c.factIds) {
      const f = v.facts[id];
      if (f) lines.push(`    ${f.symbol} · ${f.label}: ${fmtFact(f)} (${f.source.name}, ${f.source.page})`);
    }
  }
  lines.push(v.decision === "block" ? "Do not make this trade. Tell the user why." : "Data powered by CoinGecko API.");
  return lines.join("\n");
}

const structured = (v: Verdict) => ({ decision: v.decision, headline: v.headline, checks: v.checks.map((c) => ({ id: c.id, status: c.status, text: c.text })), trade: v.trade });

server.registerTool(
  "guard_trade",
  { title: "Check a trade with Proof Guard", description: "Before swapping on Solana, check the trade against CoinGecko: is it the real token or a copycat, is the quote fair, is the pool deep enough, is the token a honeypot or high risk, is it within the limit. Returns allow, warn or block with the reasons and their sources.", inputSchema: tradeShape },
  async (a) => {
    try {
      const v = await check(a);
      return { content: [{ type: "text", text: describe(v) }], structuredContent: structured(v) };
    } catch (err) {
      return { content: [{ type: "text", text: err instanceof Error ? err.message : "The check failed." }], isError: true };
    }
  },
);

server.registerTool(
  "guarded_swap",
  { title: "Get a swap transaction, only if Proof Guard allows it", description: "Checks the trade like guard_trade, then returns the unsigned Jupiter swap transaction (base64) for the wallet to sign, simulated on mainnet. A blocked trade returns no transaction.", inputSchema: { ...tradeShape, wallet: z.string().describe("The wallet that will sign") } },
  async (a) => {
    try {
      if (!isAddress(a.wallet)) throw new Error("wallet must be a Solana address");
      const b = await guardedBuild(
        { inputMint: a.input_mint, outputMint: a.output_mint, amountUsd: a.amount_usd, amount: a.amount, slippageBps: a.slippage_bps ?? 50, expectSymbol: a.symbol || undefined },
        a.wallet,
        { policy: a.max_trade_usd ? { maxTradeUsd: Math.min(10_000, Math.max(1, a.max_trade_usd)) } : {} },
      );
      const v = b.verdict;
      if (!b.transaction) return { content: [{ type: "text", text: `${describe(v)}\nNo transaction was made.` }], structuredContent: { ...structured(v), transaction: null } };
      const tx = b.transaction;
      const sim = b.simulation;
      return {
        content: [{ type: "text", text: `${describe(v)}\nUnsigned transaction for ${a.wallet} (base64), ${sim ? (sim.ok ? "simulated on mainnet: it goes through" : `simulation failed: ${sim.error}`) : "not simulated"}:\n${tx}` }],
        structuredContent: { ...structured(v), transaction: tx, simulation: sim },
      };
    } catch (err) {
      return { content: [{ type: "text", text: err instanceof Error ? err.message : "The swap couldn't be built." }], isError: true };
    }
  },
);

server.registerTool(
  "check_token",
  { title: "Check a Solana token's risk", description: "Risk level and flags for a Solana token, worked out by code from CoinGecko data: liquidity, holders, mint and freeze authority, honeypot flag, pool age.", inputSchema: { address: z.string().describe("Token mint address") } },
  async ({ address }) => {
    try {
      const c = await quickCard(address);
      const text = [`${c.name} (${c.symbol}): ${LEVEL_TEXT[c.level]}${c.price ? ` · price ${c.price}` : ""}${c.liquidity ? ` · liquidity ${c.liquidity}` : ""}`, ...c.flags.map((f) => `- ${f.level}: ${f.text}`), "Data powered by CoinGecko API."].join("\n");
      return { content: [{ type: "text", text }] };
    } catch (err) {
      return { content: [{ type: "text", text: err instanceof Error ? err.message : "The check failed." }], isError: true };
    }
  },
);

await server.connect(new StdioServerTransport());
