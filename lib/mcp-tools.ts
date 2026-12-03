// Proof Guard's MCP tools, shared by the local server (mcp/server.ts, stdio) and the public one
// (app/mcp/route.ts, Streamable HTTP at /mcp). Any MCP agent gets the same four tools:
//   find_token   a ticker or name -> the real token, ranked by real trading (copycats can't fake that)
//   check_token  a token's risk level and flags, worked out by code from CoinGecko data
//   guard_trade  check a swap: allow, warn or block, every check, and the facts behind each one
//   guarded_swap the same check, then the unsigned Jupiter transaction, only for a trade that passed
//   vault_swap / vault_execute  the same, from a guarded vault where Proof Guard is a required co-signer

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { LEVEL_TEXT, quickCard, resolveToken } from "./card";
import { fmtFact } from "./facts";
import { guardTrade, type Verdict } from "./guard";
import { isAddress } from "./solana";
import { guardedBuild } from "./swapflow";

const INSTRUCTIONS = `Proof Guard checks a Solana trade against CoinGecko data before anything is signed.
Call guard_trade (or guarded_swap, which also returns the transaction) before every swap your agent makes.
If the decision is "block", do not make the trade: tell the user why, with the reasons given.
Unknown token? Use find_token to get the real mint from a ticker: copycats often reuse famous names.`;

const tradeShape = {
  input_mint: z.string().describe("Mint of the token paid with (SOL: So11111111111111111111111111111111111111112, USDC: EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v)"),
  output_mint: z.string().describe("Mint of the token received"),
  amount_usd: z.number().optional().describe("Size in US dollars (or give amount)"),
  amount: z.number().optional().describe("Size in input tokens (or give amount_usd)"),
  slippage_bps: z.number().int().optional().describe("Slippage in basis points, default 50"),
  symbol: z.string().optional().describe("The ticker the user asked for, if they named one: a different token at this address is blocked"),
  max_trade_usd: z.number().optional().describe("The owner's limit for one trade, default 1000"),
};

type TradeArgs = { input_mint: string; output_mint: string; amount_usd?: number; amount?: number; slippage_bps?: number; symbol?: string; max_trade_usd?: number };

const intentOf = (a: TradeArgs) => ({ inputMint: a.input_mint, outputMint: a.output_mint, amountUsd: a.amount_usd, amount: a.amount, slippageBps: a.slippage_bps ?? 50, expectSymbol: a.symbol || undefined });
const policyOf = (a: TradeArgs) => (a.max_trade_usd ? { maxTradeUsd: Math.min(10_000, Math.max(1, a.max_trade_usd)) } : {});

/** The verdict as text an agent can read and repeat: every check with the facts it rests on and their source. */
export function describe(v: Verdict): string {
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
const fail = (err: unknown, what: string) => ({ content: [{ type: "text" as const, text: err instanceof Error ? err.message : what }], isError: true });

export function buildServer(opts: { onVerdict?: (v: Verdict) => void } = {}): McpServer {
  const server = new McpServer({ name: "proof-guard", version: "0.3.0" }, { instructions: INSTRUCTIONS });
  const seen = (v: Verdict) => {
    opts.onVerdict?.(v);
    return v;
  };

  server.registerTool(
    "find_token",
    { title: "Find the real Solana token for a ticker", description: "A ticker or name (BONK, dogwifhat) -> the token with by far the most real trading on CoinGecko, with its risk card. Copycats reuse famous names and can fake liquidity, not months of trading.", inputSchema: { query: z.string().describe("Ticker or name") } },
    async ({ query }) => {
      try {
        const mint = await resolveToken(query);
        if (!mint) return { content: [{ type: "text", text: `Nothing on Solana matches "${query}".` }] };
        const c = await quickCard(mint);
        return { content: [{ type: "text", text: `${c.name} (${c.symbol}) · mint ${mint} · ${LEVEL_TEXT[c.level]}${c.liquidity ? ` · liquidity ${c.liquidity}` : ""}\nData powered by CoinGecko API.` }], structuredContent: { mint, symbol: c.symbol, level: c.level } };
      } catch (err) {
        return fail(err, "The lookup failed.");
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
        return fail(err, "The check failed.");
      }
    },
  );

  server.registerTool(
    "guard_trade",
    { title: "Check a trade with Proof Guard", description: "Call before every Solana swap. Checks the trade against CoinGecko and a live Jupiter quote: the real token or a copycat, a fair price, slippage, pool depth, honeypot or high risk, the owner's limit. Returns allow, warn or block with the reasons and their sources.", inputSchema: tradeShape },
    async (a) => {
      try {
        const v = seen(await guardTrade(intentOf(a), { policy: policyOf(a) }));
        return { content: [{ type: "text", text: describe(v) }], structuredContent: structured(v) };
      } catch (err) {
        return fail(err, "The check failed.");
      }
    },
  );

  server.registerTool(
    "guarded_swap",
    { title: "Get a swap transaction, only if Proof Guard allows it", description: "Checks the trade like guard_trade, then returns the unsigned Jupiter swap transaction (base64) for the wallet to sign, simulated on mainnet first. A blocked trade returns no transaction. Proof Guard never signs or holds keys.", inputSchema: { ...tradeShape, wallet: z.string().describe("The wallet that will sign") } },
    async (a) => {
      try {
        if (!isAddress(a.wallet)) throw new Error("wallet must be a Solana address");
        const b = await guardedBuild(intentOf(a), a.wallet, { policy: policyOf(a), onVerdict: (v) => void seen(v) });
        const v = b.verdict;
        if (!b.transaction) return { content: [{ type: "text", text: `${describe(v)}\nNo transaction was made.` }], structuredContent: { ...structured(v), transaction: null } };
        const sim = b.simulation;
        return {
          content: [{ type: "text", text: `${describe(v)}\nUnsigned transaction for ${a.wallet} (base64), ${sim ? (sim.ok ? "simulated on mainnet: it goes through" : `simulation failed: ${sim.error}`) : "not simulated"}:\n${b.transaction}` }],
          structuredContent: { ...structured(v), transaction: b.transaction, simulation: sim },
        };
      } catch (err) {
        return fail(err, "The swap couldn't be built.");
      }
    },
  );

  server.registerTool(
    "vault_swap",
    { title: "Trade from a guarded vault", description: "For a guarded vault (a Squads multisig of your wallet and Proof Guard, 2 of 2): Proof Guard checks the trade and, if it passes, returns its signed half (vault transaction + proposal + its approval) for the owner to sign and send, then call vault_execute. Nothing leaves a guarded vault without Proof Guard's approval.", inputSchema: { multisig: z.string().describe("The guarded vault's multisig address"), ...tradeShape } },
    async (a) => {
      try {
        const { Connection, PublicKey } = await import("@solana/web3.js");
        const { guardedVaultSwap } = await import("./vault");
        const conn = new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
        const t = await guardedVaultSwap(conn, new PublicKey(a.multisig), intentOf(a), { policy: policyOf(a) });
        seen(t.verdict);
        return { content: [{ type: "text", text: `${describe(t.verdict)}${t.transaction ? `\nProof Guard's signed half, for the owner to sign and send (base64), vault transaction #${t.index}:\n${t.transaction}` : "\nNo transaction was made."}` }], structuredContent: { ...structured(t.verdict), transaction: t.transaction, index: t.index, vault: t.vault } };
      } catch (err) {
        return fail(err, "The vault trade couldn't be built.");
      }
    },
  );

  server.registerTool(
    "vault_execute",
    { title: "Approve and execute a guarded vault trade", description: "After the owner sent Proof Guard's half of a vault trade: the owner's approve + execute transaction (unsigned, base64).", inputSchema: { multisig: z.string(), owner: z.string(), index: z.string().describe("The vault transaction number from vault_swap") } },
    async (a) => {
      try {
        const { Connection, PublicKey } = await import("@solana/web3.js");
        const { approveAndExecuteTx } = await import("./vault");
        const conn = new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
        const tx = await approveAndExecuteTx(conn, new PublicKey(a.multisig), new PublicKey(a.owner), BigInt(a.index));
        return { content: [{ type: "text", text: `Unsigned approve + execute transaction for ${a.owner} (base64):\n${tx}` }], structuredContent: { transaction: tx } };
      } catch (err) {
        return fail(err, "The execute transaction couldn't be built.");
      }
    },
  );

  return server;
}
