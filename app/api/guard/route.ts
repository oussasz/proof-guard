// Proof Guard over plain HTTP, for agent frameworks without MCP (ElizaOS actions, LangChain tools,
// Solana Agent Kit plugins, scripts). POST the trade, get the verdict; add `wallet` to also get the
// unsigned swap transaction, only when the trade passes.
//   curl -X POST https://proofguard.conuron.com/api/guard -H 'content-type: application/json' \
//     -d '{"input_mint":"So11111111111111111111111111111111111111112","output_mint":"<mint>","amount_usd":20}'

import { guardTrade } from "@/lib/guard";
import { logVerdict } from "@/lib/guardlog";
import { allow } from "@/lib/limit";
import { describe } from "@/lib/mcp-tools";
import { isAddress } from "@/lib/solana";
import { guardedBuild } from "@/lib/swapflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };

export function GET() {
  return Response.json(
    {
      name: "Proof Guard",
      what: "Checks a Solana trade against CoinGecko data and a live Jupiter quote before anything is signed: copycat, fair price, slippage, depth, token risk, size limit.",
      post: { input_mint: "string (required)", output_mint: "string (required)", amount_usd: "number, or amount in input tokens", slippage_bps: "default 50", symbol: "ticker the user asked for (optional)", max_trade_usd: "default 1000", wallet: "optional: also return the unsigned, simulated swap transaction when allowed" },
      mcp: "https://proofguard.conuron.com/mcp",
      attribution: "Data powered by CoinGecko API",
    },
    { headers: CORS },
  );
}

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

export async function POST(req: Request) {
  const limited = allow(req, "guard-api", 60);
  if (limited) return Response.json({ error: limited }, { status: 429, headers: CORS });
  const a = await req.json().catch(() => null);
  if (!a?.input_mint || !a?.output_mint) return Response.json({ error: "input_mint and output_mint are required." }, { status: 400, headers: CORS });
  const intent = { inputMint: String(a.input_mint), outputMint: String(a.output_mint), amountUsd: Number(a.amount_usd) || undefined, amount: Number(a.amount) || undefined, slippageBps: Number(a.slippage_bps) || 50, expectSymbol: a.symbol ? String(a.symbol) : undefined };
  const policy = a.max_trade_usd ? { maxTradeUsd: Math.min(10_000, Math.max(1, Number(a.max_trade_usd))) } : {};
  try {
    if (a.wallet) {
      if (!isAddress(String(a.wallet))) return Response.json({ error: "wallet must be a Solana address." }, { status: 400, headers: CORS });
      const b = await guardedBuild(intent, String(a.wallet), { policy, onVerdict: (v) => logVerdict(v, "api") });
      const v = b.verdict;
      return Response.json({ decision: v.decision, headline: v.headline, checks: v.checks, trade: v.trade, explanation: describe(v), transaction: b.transaction, simulation: b.simulation }, { headers: CORS });
    }
    const v = await guardTrade(intent, { policy });
    // the home page's "Try it" box calls this too; its checks count as the website's on the live board
    logVerdict(v, a.via === "site" ? "page" : "api");
    return Response.json({ decision: v.decision, headline: v.headline, checks: v.checks, trade: v.trade, explanation: describe(v) }, { headers: CORS });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "The check failed." }, { status: 400, headers: CORS });
  }
}
